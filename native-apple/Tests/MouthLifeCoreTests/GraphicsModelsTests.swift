import XCTest
@testable import MouthLifeCore

/// The sculpted teeth, the plaque relief, the toothbrush and the far city row (docs/graphics-refresh.md).
final class GraphicsModelsTests: XCTestCase {
    private var repo: URL {
        URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    }
    private var worlds: [WorldCartridge] { WorldRegistry.allWorlds }

    func testLoweredCrownsKeepTheirBuriedFeet() throws {
        let canal = try XCTUnwrap(worlds.first { $0.id == "world_7" })
        for world in worlds {
            let scale = world.id == canal.id ? 0.65 : 1.0
            for wall in world.wallBoxes {
                let shelf = world.id == "world_6" && wall.minZ == 14.59 && wall.maxZ == 17.41
                XCTAssertEqual(ToothModels.wallHeightScale(world, wall: wall), shelf ? 0.5 : scale)
            }
            let crowns = ToothModels.stagePlaces(world).filter { $0.quadCode != ToothModels.rimFlag }
            var low = 0, shelfCrowns = 0, horizontalLips = 0
            for p in crowns {
                let lock = world.interdentalAlleys.contains { gap in
                    let a = gap.endpointA, b = gap.endpointB
                    return (world.id == "world_7" || world.id == "world_8") && a.x == b.x
                        && abs(Double(p.center.z) - (a.z + b.z) / 2) < 0.01 && abs(Double(p.center.x) - a.x) < 2
                }
                let horizontalLip = (world.id == "world_6" || world.id == "world_8") && world.interdentalAlleys.contains { gap in
                    gap.endpointA.z == gap.endpointB.z && abs(Double(p.center.x) - (gap.endpointA.x + gap.endpointB.x) / 2) < 0.01
                        && abs(Double(p.center.z) - gap.endpointA.z) < 2
                }
                if horizontalLip { horizontalLips += 1 }
                if lock { low += 1 }
                if world.id == "world_6" && p.center.z == 16 && p.yaw == 0 {
                    shelfCrowns += 1
                    XCTAssertEqual(Double(p.half.y) * 2, 2.95 * 0.5, accuracy: 1e-6)
                    XCTAssertEqual(p.center.y - p.half.y, -0.5, accuracy: 1e-6)
                    let floor = sampleTerrainHeight(cartridge: world, x: Double(p.center.x), z: 16)
                    XCTAssertGreaterThan(Double(p.center.y + p.half.y) - floor, 0.45)
                } else {
                    XCTAssertEqual(Double(p.half.y) * 2, 2.95 * (horizontalLip ? 0.32 : lock ? 0.36 : scale), accuracy: 1e-6)
                }
            }
            XCTAssertEqual(horizontalLips, world.id == "world_6" ? 8 : world.id == "world_8" ? 4 : 0)
            XCTAssertEqual(shelfCrowns, world.id == "world_6" ? 8 : 0)
            XCTAssertEqual(low, world.id == "world_7" ? 8 : world.id == "world_8" ? 2 : 0)
        }
        let first = try XCTUnwrap(ToothModels.stagePlaces(canal).first)
        let ground = sampleTerrainHeight(cartridge: canal, x: 4.6, z: 12)
        XCTAssertEqual(Double(first.center.y - first.half.y), ground - 0.75, accuracy: 1e-6)
    }

    func testBaltimoreSideTeethClearBothFoilsAndLanterns() throws {
        let canal = try XCTUnwrap(worlds.first { $0.id == "world_7" })
        let sides = ToothModels.stagePlaces(canal).filter { $0.quadCode == ToothModels.rimFlag && $0.yaw != 0 }
        for west in [true, false] {
            let row = sides.filter { ($0.center.x < 32) == west }
            XCTAssertEqual(row.count, 8)
            for tooth in row {
                let bank = west ? 3.0 : 61.0
                let clearance = abs(Double(tooth.center.x) - bank) + GameConfig.probeRadius - Double(tooth.half.z)
                XCTAssertGreaterThanOrEqual(clearance, 1.79)
                for f in CitySkyline.propDepthFractions {
                    let gap = abs(Double(tooth.center.z) - f * canal.worldDepth) - Double(tooth.half.x)
                    XCTAssertGreaterThanOrEqual(gap, 0.77)
                }
            }
        }
    }

    func testTheAppShipsTheWebsOwnFiles() throws {
        let pairs = [("src/assets/models/teeth", "teeth"), ("src/assets/models/stage", "stage")]
        for (web, apple) in pairs {
            let names = try FileManager.default.contentsOfDirectory(atPath: repo.appendingPathComponent(web).path).filter { !$0.hasPrefix(".") }
            XCTAssertFalse(names.isEmpty)
            for name in names {
                let a = try Data(contentsOf: repo.appendingPathComponent(web).appendingPathComponent(name))
                let b = try Data(contentsOf: repo.appendingPathComponent("native-apple/MouthLifeApp/AppleModels/\(apple)/\(name)"))
                XCTAssertEqual(a, b, name)
            }
        }
        for name in ["toothbrush", "floss_pick"].flatMap({ ["\($0).mlp", "\($0).webp", "\($0)_normal.webp"] }) {
            let a = try Data(contentsOf: repo.appendingPathComponent("src/assets/models/props/\(name)"))
            let b = try Data(contentsOf: repo.appendingPathComponent("native-apple/MouthLifeApp/AppleModels/tools/\(name)"))
            XCTAssertEqual(a, b, name)
        }
    }

    func testEveryToothFillsItsPlaceWithItsFacesOutward() throws {
        for name in ToothModels.Name.allCases {
            for file in ["\(name.rawValue)", "\(name.rawValue)_stage"] {
                let url = repo.appendingPathComponent("src/assets/models/teeth/\(file).mlp")
                guard FileManager.default.fileExists(atPath: url.path) else { continue }
                let mesh = try ModelFile.decodeMesh(Data(contentsOf: url))
                for flipped in [false, true] {
                    var out = ToothModels.Buffers()
                    let place = ToothModels.Place(name: name, center: [3, 1, -2], half: [0.6, 1, 0.5], yaw: .pi / 2, quadCode: 2, toothCode: 0.4, flipped: flipped)
                    ToothModels.append(mesh, at: place, to: &out)
                    XCTAssertEqual(out.indices.count, mesh.triangleCount * 3)
                    func span(_ axis: Int) -> (Float, Float) {
                        let v = stride(from: axis, to: out.positions.count, by: 3).map { out.positions[$0] }
                        return (v.min()!, v.max()!)
                    }
                    // turned a quarter: its width runs along z
                    XCTAssertEqual(span(0).0, 2.5, accuracy: 1e-3, file); XCTAssertEqual(span(0).1, 3.5, accuracy: 1e-3, file)
                    XCTAssertEqual(span(1).0, 0, accuracy: 1e-3, file); XCTAssertEqual(span(1).1, 2, accuracy: 1e-3, file)
                    XCTAssertEqual(span(2).0, -2.6, accuracy: 1e-3, file); XCTAssertEqual(span(2).1, -1.4, accuracy: 1e-3, file)
                    var agree = 0
                    for t in stride(from: 0, to: out.indices.count, by: 3) {
                        func v(_ a: [Float], _ k: Int) -> SIMD3<Float> { let i = Int(out.indices[t + k]) * 3; return [a[i], a[i + 1], a[i + 2]] }
                        let e1 = v(out.positions, 1) - v(out.positions, 0), e2 = v(out.positions, 2) - v(out.positions, 0)
                        let face = SIMD3<Float>(e1.y * e2.z - e1.z * e2.y, e1.z * e2.x - e1.x * e2.z, e1.x * e2.y - e1.y * e2.x)
                        let n = v(out.normals, 0) + v(out.normals, 1) + v(out.normals, 2)
                        if (face * n).sum() >= 0 { agree += 1 }
                    }
                    XCTAssertGreaterThan(Double(agree) / Double(mesh.triangleCount), 0.97, "\(file) flipped \(flipped)")
                }
            }
        }
    }

    func testAStagesTeethFillTheWallsAndTheArchIsOnlyForShow() {
        for cart in worlds {
            let places = ToothModels.stagePlaces(cart)
            // wall by wall, in order (two walls may cross): the crowns stand side by side and fill the box
            var crowns = places.filter { $0.quadCode == 0 }[...]
            for w in cart.wallBoxes + buildAlleyWalls(cart) {
                var area = 0.0
                while area < (w.maxX - w.minX) * (w.maxZ - w.minZ) - 0.01, let p = crowns.popFirst() {
                    XCTAssertTrue(Double(p.center.x) > w.minX && Double(p.center.x) < w.maxX && Double(p.center.z) > w.minZ && Double(p.center.z) < w.maxZ, cart.id)
                    area += Double(4 * p.half.x * p.half.z)
                }
                XCTAssertEqual(area, (w.maxX - w.minX) * (w.maxZ - w.minZ), accuracy: 0.01, cart.id)
            }
            XCTAssertTrue(crowns.isEmpty, "\(cart.id): a crown without a wall")
            let rim = places.filter { $0.quadCode == ToothModels.rimFlag }
            XCTAssertGreaterThan(rim.count, 10)
            for p in rim {
                XCTAssertFalse(cart.playableMaskBoxes.contains {
                    Double(p.center.x) > $0.minX && Double(p.center.x) < $0.maxX && Double(p.center.z) > $0.minZ && Double(p.center.z) < $0.maxZ
                }, "a tooth of the arch stands on the board of \(cart.id)")
            }
        }
    }

    /// The shader tints ivory only what carries a tooth number; its floor has none.
    func testEveryStageCrownCarriesAToothNumber() {
        for cart in worlds {
            for place in ToothModels.stagePlaces(cart) {
                XCTAssertGreaterThan(place.toothCode, 0.025, cart.id)
                XCTAssertLessThanOrEqual(place.toothCode, 0.95, cart.id)
            }
        }
    }

    /// The grid reaches the shader as stored, on a phone (a texture) and in the simulator (a picture in a linear space),
    /// so the shader takes it as it is. A check of the source: the app's shaders cannot be run from this package.
    func testThePlaqueGridIsReadAsStoredEverywhere() throws {
        let render = repo.appendingPathComponent("native-apple/MouthLifeApp/Render")
        let source = try String(contentsOf: render.appendingPathComponent("EnamelShaders.swift"), encoding: .utf8)
        let domes = try String(contentsOf: render.appendingPathComponent("ProceduralMeshBuilder.swift"), encoding: .utf8)
        let uploader = try XCTUnwrap(source.components(separatedBy: "class SurfaceTextureUploader").last?.components(separatedBy: "// MARK:").first)
        XCTAssertTrue(uploader.contains("pixelFormat: .rgba8Unorm,"))
        XCTAssertTrue(uploader.contains("colorSpace = CGColorSpace(name: CGColorSpace.linearSRGB)"))
        XCTAssertTrue(source.contains("float rawPlaque = surf.r;"))
        for shader in [source, domes] {
            let reads = shader.components(separatedBy: "\n").filter { $0.contains("surfaceMap.sample(") }
            XCTAssertFalse(reads.isEmpty)
            for line in reads { XCTAssertFalse(line.contains("pow("), line) }
            XCTAssertFalse(shader.contains("enamelStored"))
        }
    }

    func testTheFarRowUsesTheCitysOwnModelsWithinItsBudget() throws {
        for (city, row) in CityDistantRow.rows {
            let kit = try ModelFile.decodeKit(Data(contentsOf: repo.appendingPathComponent("src/quest/assets/ride/\(city).mlk")))
            let places = CityDistantRow.places(kit: city)
            XCTAssertEqual(places.count, 30)
            XCTAssertEqual(Set(places.map(\.building.model)), Set(row.map(\.model)))
            let triangles = try places.reduce(0) { sum, p in
                let model = try XCTUnwrap(kit.models[p.building.model], p.building.model)
                return sum + (p.building.full ? model.near : model.far).triangleCount
            }
            XCTAssertLessThan(triangles, 30_000, city)
        }
        XCTAssertTrue(CityDistantRow.places(kit: "accra").isEmpty)
    }
}

/// The stage's arch and what its enamel shader does with the plaque.
final class StageLookTests: XCTestCase {
    private let repo = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()

    /// The enamel shader's lines, spaces evened out. A check of the source: the app's shaders cannot be run from here.
    private func enamelShader() throws -> [String] {
        try String(contentsOf: repo.appendingPathComponent("MouthLifeApp/Render/EnamelShaders.swift"), encoding: .utf8)
            .components(separatedBy: "\n").map { $0.trimmingCharacters(in: .whitespaces) }
    }

    /// A crown reads the street's plaque and wears it only as a collar at its neck, so the Dye Scan stays there too.
    func testTheDyeMarksOnlyTheCollarACrownWears() throws {
        let lines = try enamelShader()
        for name in ["plaqueMask", "dyeAmount"] {
            let line = try XCTUnwrap(lines.first { $0.hasPrefix("float \(name) = ") })
            XCTAssertTrue(line.contains("* collar"), line)
        }
    }

    /// Accra's plaque looked alight under full folds: there the web halves the hollows and the fold light, on ultra only.
    func testAccrasFoldsAreAsShallowAsTheWebs() throws {
        let web = try String(contentsOf: repo.deletingLastPathComponent().appendingPathComponent("src/engine/render/stageSurface.ts"), encoding: .utf8)
        XCTAssertTrue(web.contains("STAGE_SKY.folds.value = hostId === 'accra' ? 0.5 : 1;"))
        for host in CitySkylineArt.hostIds { XCTAssertEqual(StageSky.folds(host: host), host == "accra" ? 0.5 : 1, host) }
        let lines = try enamelShader()
        XCTAssertTrue(lines.contains("float folds = detailTier > 1 ? skyGlossMatrix[2].y : 1.0;"))
        XCTAssertTrue(lines.contains { $0.hasPrefix("slimeAlbedo = mix(hollow, slimeAlbedo,") && $0.contains("1.0 - folds") })
        XCTAssertTrue(lines.contains { $0.hasPrefix("plaqueLit *= 1.0 +") && $0.hasSuffix("* filmGround * folds;") })
        XCTAssertTrue(lines.contains { $0.contains("Float(StageSky.folds(host: hostId))") })
    }

    /// The grid can hold no plaque under a row of teeth and says so in its alpha: gum shows there, without a rim.
    func testTheGroundUnderARowOfTeethIsGum() throws {
        let cart = try XCTUnwrap(WorldRegistry.allWorlds.first { $0.hostId == "tokyo" })
        let grid = OralSurfaceGrid(cartridge: cart)
        _ = grid.syncRgbaBuffer(bChannelMode: cart.bChannelMode, chemistry: nil)
        let wall = try XCTUnwrap(cart.wallBoxes.first)
        let col = Int((wall.minX + wall.maxX) / 2 / cart.worldWidth * Double(grid.gridW))
        let row = Int((wall.minZ + wall.maxZ) / 2 / cart.worldDepth * Double(grid.gridH))
        XCTAssertEqual(grid.rgbaBuffer[(row * grid.gridW + col) * 4 + 3], 0)

        let lines = try enamelShader()
        XCTAssertTrue(lines.contains("bool stageFloor = !mouth && !rim && toothId < -0.5;"))
        XCTAssertTrue(lines.contains("float bare = smoothstep(0.35, 0.65, surf.a);"))
        XCTAssertTrue(lines.contains("baseColor = mix(skyGlossMatrix[3].xyz * (0.45 + 0.55 * wrapDiff), baseColor, bare);"))
        XCTAssertTrue(lines.contains("if (!mouth) { contourEdge *= smoothstep(0.7, 0.98, surf.a); }"))
    }

    /// The cleared street wears the web's polish: the picture's tone, and the sky mixed in, never added.
    func testTheClearedStreetWearsTheWebsPolish() throws {
        let app = repo.appendingPathComponent("MouthLifeApp/Render")
        let library = try String(contentsOf: app.appendingPathComponent("ToothModelLibrary.swift"), encoding: .utf8)
        XCTAssertTrue(library.contains("data(\"enamel_polish\", in: \"AppleModels/stage\""))
        let web = try String(contentsOf: repo.deletingLastPathComponent().appendingPathComponent("src/engine/render/stageSurface.ts"), encoding: .utf8)
        let shader = try enamelShader().joined(separator: "\n")
        XCTAssertTrue(shader.contains("forKey: \"stagePolish\""))
        // the same numbers in both, but for the shading languages' own words
        for line in [
            "cleanEnamel *= mix(vec3(1.04, 0.99, 0.915), vec3(0.96, 0.99, 1.04), polish.b);",
            "float streak = 1.0 - smoothstep(0.0, 0.34, abs(mirrored.y - 0.64));",
            "min(0.45, 0.07 + 0.6 * fresnel + 0.16 * streak * streak) * (1.0 - plaqueMask)",
            "cleanEnamel = mix(cleanEnamel, sky, shine);",
        ] {
            XCTAssertTrue(web.contains(line), line)
            XCTAssertTrue(shader.contains(line.replacingOccurrences(of: "vec3", with: "float3")), line)
        }
    }

    func testNoToothOfTheArchIsSunkInItsGumToAHalfMoon() {
        for cart in WorldRegistry.allWorlds {
            let seams = ToothSeams.seamsX(cart)
            let rim = ToothModels.stagePlaces(cart).filter { $0.quadCode == ToothModels.rimFlag }
            XCTAssertFalse(rim.isEmpty, cart.id)
            for p in rim {
                let top = Double(p.center.y + p.half.y)
                // how far the crown stands out of the gum's highest line under it, across its width
                let clear = stride(from: -1.0, through: 1.0, by: 0.1).map { across in
                    top - stride(from: -1.0, through: 1.0, by: 0.1).map { deep in
                        let u = Double(p.half.x) * across, v = Double(p.half.z) * deep
                        let x = Double(p.center.x) + u * cos(Double(p.yaw)) + v * sin(Double(p.yaw))
                        let z = Double(p.center.z) - u * sin(Double(p.yaw)) + v * cos(Double(p.yaw))
                        return GumBed.height(inside: GumBed.inside(cart.playableMaskBoxes, x: x, z: z), papilla: GumBed.papilla(seams, x: x))
                    }.max()!
                }
                // a gum point may reach up beside it, never over it
                XCTAssertGreaterThan(clear.min()!, 0.05, "\(cart.id) at \(p.center.x), \(p.center.z)")
                XCTAssertGreaterThan(clear.reduce(0, +) / Double(clear.count), 0.45, "\(cart.id) at \(p.center.x), \(p.center.z)")
            }
        }
    }
}
