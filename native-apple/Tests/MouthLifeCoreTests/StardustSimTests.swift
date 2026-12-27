import Foundation
import Metal
import simd
import XCTest
@testable import MouthLifeCore

/// The GPU stardust's shared spec: the same numbers as tests/stardustSim.test.ts, read from the one
/// fixture both editions pin (tests/fixtures/stardustSim.json, written by
/// `npx vite-node scripts/stardust-shapes.ts --pins`), and the Metal kernel checked step for step
/// against the CPU reference on this Mac's GPU.
final class StardustSimTests: XCTestCase {
    typealias S = StardustSim
    typealias V = SIMD3<Double>

    static let all: [MolarFinish] = [.pristine, .pristine, .pristine, .pristine, .pristine]
    static let mixed: [MolarFinish] = [.pristine, .polished, .clean, .pristine, .pristine]

    lazy var pins: [String: Any] = {
        let url = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("tests/fixtures/stardustSim.json")
        let data = try! Data(contentsOf: url)
        return try! JSONSerialization.jsonObject(with: data) as! [String: Any]
    }()

    func nums(_ v: Any?) -> [Double] { (v as! [Any]).map { ($0 as! NSNumber).doubleValue } }
    func rows(_ v: Any?) -> [[Double]] { (v as! [Any]).map { nums($0) } }

    func close(_ got: [Double], _ want: [Double], _ tol: Double, _ what: String, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertEqual(got.count, want.count, what, file: file, line: line)
        for (i, (g, w)) in zip(got, want).enumerated() {
            XCTAssertEqual(g, w, accuracy: tol, "\(what)[\(i)]", file: file, line: line)
        }
    }

    func first(_ L: S.Layout, _ e: Int) -> Int { L.home.firstIndex(of: e)! }

    func stateRow(_ s: S.State) -> [Double] { [s.p.x, s.p.y, s.p.z, Double(s.emitter), s.v.x, s.v.y, s.v.z, 0] }

    /// The web's runSteps (scripts/stardust-shapes.ts): the frames, shape and touch each step.
    func run(_ L: S.Layout, _ seg: S.Segment, _ wi: Int, _ state: inout [S.State], from: Double, steps: Int, touch: ((Double) -> [Double]?)? = nil) {
        for i in 0..<steps {
            let t = from + Double(i) * S.dt
            let m = S.morph(seg, t)
            let env = S.Env(
                t0: t,
                emitters: S.emitterFrames(seg, t, worldIndex: wi, reducedMotion: false),
                morph: m.amount,
                shape: m.shape,
                shapeFrame: S.shapeFrame(seg, t, reducedMotion: false),
                shapeVel: S.shapeFrameVelocity(seg, t, reducedMotion: false),
                touch: touch?(t) ?? [0, 0, 0, 0, 0, 0, 1, -100, 0, 0, 0, 0]
            )
            S.step(L, &state, env: env)
        }
    }

    // MARK: The same numbers as the web

    func testSeedsAndLayoutsMatchTheWeb() {
        let seeds = nums(pins["seeds"]).map { UInt32($0) }
        XCTAssertEqual([S.seed(show: 0, city: 2, emitter: 5, index: 0), S.seed(show: 1, city: 0, emitter: 6, index: 319), S.seed(show: 0, city: 4, emitter: 7, index: 95)], seeds)
        XCTAssertEqual(S.random(seeds[0], 1), (pins["random"] as! NSNumber).doubleValue, accuracy: 1e-11)
        XCTAssertEqual(S.Tier.allCases.reversed().map { S.layout(.city, worldIndex: 3, finishes: Self.mixed, tier: $0).count }, nums(pins["cityCounts"]).map { Int($0) })
        XCTAssertEqual(S.Tier.allCases.reversed().map { S.layout(.ending, worldIndex: 0, finishes: Self.all, tier: $0).count }, nums(pins["endingCounts"]).map { Int($0) })
        XCTAssertEqual(S.Tier.allCases.reversed().map { S.layout(.ending, worldIndex: 0, finishes: Self.mixed, tier: $0).count }, nums(pins["endingMixed"]).map { Int($0) })

        let Lc = S.layout(.city, worldIndex: 3, finishes: Self.mixed, tier: .ultra)
        let Le = S.layout(.ending, worldIndex: 0, finishes: Self.all, tier: .ultra)
        func check(_ L: S.Layout, _ want: Any) {
            let w = want as! [String: Any]
            let k = (w["k"] as! NSNumber).intValue
            XCTAssertEqual(L.home[k], (w["home"] as! NSNumber).intValue)
            XCTAssertEqual(L.join[k], (w["join"] as! NSNumber).intValue)
            XCTAssertEqual(L.joinCue[k], (w["joinCue"] as! NSNumber).doubleValue)
            XCTAssertEqual(L.tint[k], (w["tint"] as! NSNumber).intValue)
            XCTAssertEqual(L.shapeColor0[k], UInt32((w["c0"] as! NSNumber).intValue))
            close([L.u1[k], L.speed[k], L.phase[k], L.size[k], L.twinkle[k]], [w["u1"], w["speed"], w["phase"], w["size"], w["twinkle"]].map { ($0 as! NSNumber).doubleValue }, 1e-11, "mote \(k)")
            close([L.axis[k].x, L.axis[k].y, L.axis[k].z], nums(w["axis"]), 1e-11, "axis \(k)")
            close([L.shape0[k].x, L.shape0[k].y], nums(w["shape0"]), 1e-11, "shape \(k)")
        }
        let cityMotes = pins["cityMotes"] as! [Any]
        XCTAssertEqual((cityMotes[1] as! [String: Any])["k"] as! NSNumber, NSNumber(value: first(Lc, S.Emitter.prize)))
        cityMotes.forEach { check(Lc, $0) }
        (pins["endingMotes"] as! [Any]).forEach { check(Le, $0) }
        let s1 = nums(pins["endingShape1"])
        close([Le.shape1[300].x, Le.shape1[300].y, Double(Le.shapeColor1[300])], s1, 1e-11, "shape1")
    }

    func testTheShapeTableIsTheWebs() {
        XCTAssertEqual(StardustShapes.table.count, 10)
        for shape in StardustShapes.table { XCTAssertEqual(shape.count, StardustShapes.points * 3) }
        // the web's shapeTableChecksum, step for step
        var h: UInt32 = 2_166_136_261
        for shape in StardustShapes.table {
            for (i, v) in shape.enumerated() {
                let n = UInt32(truncatingIfNeeded: i % 3 == 2 ? Int(v) : Int((v * 1000).rounded()))
                h = (h ^ (n & 0xffff)) &* 16_777_619
                h = (h ^ ((n >> 16) & 0xffff)) &* 16_777_619
            }
        }
        XCTAssertEqual(h, StardustShapes.checksum)
        XCTAssertEqual(StardustShapes.checksum, 2_410_165_311)
    }

    func testBonusSignsShareOnlyTheLedge() throws {
        for world in WorldRegistry.bonusWorlds {
            let slot = try XCTUnwrap(CitySkylineArt.finaleSlot(forHost: world.hostId))
            let sign = try XCTUnwrap(CitySkylineArt.signHostIds.firstIndex(of: world.hostId))
            let campaign = S.layout(.city, worldIndex: slot, finishes: Self.all, tier: .low)
            let bonus = S.layout(.city, worldIndex: slot, finishes: Self.all, tier: .low, signIndex: sign)
            XCTAssertEqual(bonus.shapes.0, sign)
            XCTAssertEqual(bonus.shapes.1, sign)
            XCTAssertEqual(bonus.join, campaign.join)
            XCTAssertNotEqual(bonus.shapeColor0, campaign.shapeColor0)
        }
    }

    func testEveryForceAndFrameMatchesTheWeb() {
        let proxyAt: [V] = [V(0, 0, 0), V(1.5, 0.2, -0.3), V(0.06, 0.01, -1.9), V(-0.56, -0.3, 0.5)]
        for (p, want) in zip(proxyAt, rows(pins["proxy"])) {
            let r = S.proxy(p)
            close([r.d, r.n.x, r.n.y, r.n.z], want, 1e-11, "proxy")
        }
        for (p, want) in zip([[0.3, -0.2, 0.5, 3.7], [1.2, 0.9, -0.4, 61.0]], rows(pins["curl"])) {
            let c = S.curl(V(p[0], p[1], p[2]), p[3])
            close([c.x, c.y, c.z], want, 1e-11, "curl")
        }
        let frames = S.emitterFrames(.city, 18.5, worldIndex: 2, reducedMotion: false).flatMap { [$0.x, $0.y, $0.z, $0.w] }
        close(frames, nums(pins["framesCity"]), 1e-10, "frames")
        let f20 = S.emitterFrames(.city, 20.0, worldIndex: 2, reducedMotion: false)[S.Emitter.prize]
        close([f20.x, f20.y, f20.z, f20.w], nums(pins["framesCity20"]), 1e-10, "frames 20")
        let frm = S.emitterFrames(.city, 18.5, worldIndex: 2, reducedMotion: true)[S.Emitter.prize]
        close([frm.x, frm.y, frm.z, frm.w], nums(pins["framesCityRm"]), 1e-10, "frames RM")
        let times: [(S.Segment, Double)] = [(.city, 18.05), (.city, 19.0), (.city, 21.5), (.ending, 3.0), (.ending, 8.6), (.ending, 60)]
        for ((seg, t), want) in zip(times, rows(pins["alphas"])) {
            close(S.emitterAlphas(seg, t, worldIndex: 2, finishes: Self.mixed, reducedMotion: false), want, 1e-10, "alphas \(t)")
        }
        close(S.emitterAlphas(.ending, 8.6, worldIndex: 2, finishes: Self.mixed, reducedMotion: true), nums(pins["alphasRm"]), 1e-10, "alphas RM")
        let morphs: [(S.Segment, Double)] = [(.city, 18.2), (.city, 19.0), (.city, 19.9), (.ending, 52.7), (.ending, 54.6), (.ending, 66.0), (.ending, 68.8)]
        for ((seg, t), want) in zip(morphs, rows(pins["morph"])) {
            let m = S.morph(seg, t)
            close([m.amount, Double(m.shape)], want, 1e-11, "morph \(t)")
        }
        let shapeAt: [(S.Segment, Double, Bool)] = [(.city, 18.7, false), (.ending, 53.5, false), (.ending, 67, false), (.city, 18.7, true), (.ending, 53.5, true)]
        for ((seg, t, rm), want) in zip(shapeAt, rows(pins["shapeFrame"])) {
            let f = S.shapeFrame(seg, t, reducedMotion: rm)
            close([f.c.x, f.c.y, f.c.z, f.r.x, f.r.y, f.r.z, f.u.x, f.u.y, f.u.z], want, 1e-10, "shape frame \(t)")
        }
        let pose = S.molarPose(.ending, 60, reducedMotion: false)
        let wantPose = pins["pose"] as! [Any]
        close([pose.position.x, pose.position.y, pose.position.z], nums(wantPose[0]), 1e-11, "pose")
        close([pose.scale, pose.pitch, pose.yaw], wantPose[1...].map { ($0 as! NSNumber).doubleValue }, 1e-11, "pose")
    }

    func testTheTouchRuleMatchesTheWeb() {
        let pose = S.molarPose(.ending, 60, reducedMotion: false)
        let cam = S.Camera(pos: V(1, 10, 24), right: V(1, 0, 0), up: V(0, 0.98, -0.198997487421324), forward: V(0, -0.198997487421324, -0.98), tanHalf: 0.42, width: 390, height: 844)
        for (p, want) in zip([(195.0, 420.0), (20.0, 100.0)], rows(pins["touchRay"])) {
            let r = S.touchRay(p.0, p.1, camera: cam, pose: pose)
            close([r.origin.x, r.origin.y, r.origin.z, r.dir.x, r.dir.y, r.dir.z, r.hit.x, r.hit.y, r.hit.z, r.inside ? 1 : 0], want, 1e-10, "touch ray")
        }
        let vel = rows(pins["touchVel"])
        let v1 = S.touchVelocity(prev: .zero, lastHit: .zero, hit: V(0.1, 0.05, 0), dt: 1.0 / 60, first: false)
        close([v1.x, v1.y, v1.z], vel[0], 1e-10, "velocity capped")
        let v2 = S.touchVelocity(prev: V(1, 0, 0), lastHit: .zero, hit: V(0.01, 0, 0), dt: 1.0 / 60, first: false)
        close([v2.x, v2.y, v2.z], vel[1], 1e-10, "velocity smoothed")
        let v3 = S.touchVelocity(prev: V(1, 0, 0), lastHit: .zero, hit: V(0.5, 0, 0), dt: 0, first: true)
        close([v3.x, v3.y, v3.z], vel[2], 1e-10, "first sample")
        let touch: [Double] = [0, 0, 3, 1, 0, 0, -1, 5.0, 1.5, 0, 0, 0]
        let at: [[Double]] = [[0.2, 0, 0, 0, 0, 0, 5.1], [0.7, 0.1, 0, 0, 0, 0, 9], [0.05, 0, 0, 0, 0, 0, 5.05], [1.2, 0, 0, 0, 0, 0, 5.1]]
        for (p, want) in zip(at, rows(pins["touchAcc"])) {
            let a = S.touchAccel(V(p[0], p[1], p[2]), V(p[3], p[4], p[5]), touch: touch, t: p[6])
            close([a.x, a.y, a.z], want, 1e-10, "touch accel")
        }
        let off: [Double] = [0, 0, 3, 0, 0, 0, -1, 5.0, 1.5, 0, 0, 0]
        let offWant = rows(pins["touchAccOff"])
        let b1 = S.touchAccel(V(0.2, 0, 0), .zero, touch: off, t: 5.1)
        let b2 = S.touchAccel(V(0.2, 0, 0), .zero, touch: off, t: 5.3)
        close([b1.x, b1.y, b1.z], offWant[0], 1e-10, "the tap's burst after the finger lifts")
        close([b2.x, b2.y, b2.z], offWant[1], 1e-10, "and none after it")
    }

    func testCueCrossingsTheClockAndTheTierRuleMatchTheWeb() {
        XCTAssertTrue(S.crossed(21, 21 - 1.0 / 60, 21))
        XCTAssertFalse(S.crossed(21, 21, 21 + 1.0 / 60))
        XCTAssertFalse(S.crossed(-1, 0, 1.0 / 60))
        let cases: [(Double, Double, Bool)] = [(0, 1.0 / 60, false), (0, 1.0 / 120, false), (1.0 / 120, 2.0 / 120, false), (0, 0.5, false), (0, 1.0 / 60, true), (2, 1.9, false)]
        for (c, want) in zip(cases, rows(pins["advance"])) {
            let a = S.advance(simT: c.0, now: c.1, reducedMotion: c.2)
            close([Double(a.steps), a.simT, a.alpha], want, 1e-10, "advance")
        }
        let r = S.renderPos(V(1, 2, 3), V(0.6, -1.2, 0.3), alpha: 0.25)
        close([r.x, r.y, r.z], nums(pins["renderPos"]), 1e-12, "render pos")
        let tiers: [S.Tier?] = [
            S.tier(base: .ultra, heat: .nominal, lowPower: false, deviceCap: .ultra),
            S.tier(base: .ultra, heat: .nominal, lowPower: true, deviceCap: .ultra),
            S.tier(base: .ultra, heat: .fair, lowPower: false, deviceCap: .medium),
            S.tier(base: .medium, heat: .nominal, lowPower: false, deviceCap: .low),
            S.tier(base: .ultra, heat: .serious, lowPower: false, deviceCap: .ultra),
            S.tier(base: .low, heat: .nominal, lowPower: false, deviceCap: nil),
        ]
        XCTAssertEqual(tiers.map { $0?.rawValue ?? "nil" }, (pins["tier"] as! [Any]).map { ($0 as? String) ?? "nil" })
    }

    func testTheRestingPoseAndTheReferenceStepsMatchTheWeb() {
        let Lc = S.layout(.city, worldIndex: 3, finishes: Self.mixed, tier: .ultra)
        let Le = S.layout(.ending, worldIndex: 0, finishes: Self.all, tier: .ultra)
        let e0 = S.initial(Le, 0)
        for (k, want) in zip([0, 50, 200, 319], rows(pins["initEnding"])) { close(stateRow(e0[k]), want, 1e-10, "init ending \(k)") }
        let e10 = S.initial(Le, 10)
        for (k, want) in zip([0, 200], rows(pins["initEnding10"])) { close(stateRow(e10[k]), want, 1e-10, "init after the snap \(k)") }
        var c = S.initial(Lc, 17.5)
        let picks = [0, first(Lc, S.Emitter.prize), first(Lc, S.Emitter.shape)]
        for (k, want) in zip(picks, rows(pins["initCity"])) { close(stateRow(c[k]), want, 1e-10, "init city \(k)") }
        // four seconds of a city's prize: its school puffs out, the sign forms, the school joins its cusp
        run(Lc, .city, 3, &c, from: 17.5, steps: 240)
        for (k, want) in zip(picks + [first(Lc, S.Emitter.shape) + 40], rows(pins["stepCity"])) { close(stateRow(c[k]), want, 1e-7, "steps city \(k)") }
        // two seconds over the snap, a finger down at 8.6 s
        var e = S.initial(Le, 7.5)
        run(Le, .ending, 0, &e, from: 7.5, steps: 120) { t in t >= 8.6 ? [0.06, -3, -0.3, 1, 0, 1, 0, 8.6, 0.8, 0, 0.3, 0] : nil }
        for (k, want) in zip([0, 60, 250, 319], rows(pins["stepEnding"])) { close(stateRow(e[k]), want, 1e-7, "steps ending \(k)") }
    }

    func testReduceMotionHoldsStillAndTheKillSwitchLatchesAsOnTheWeb() {
        XCTAssertEqual(S.advance(simT: 3, now: 9, reducedMotion: true).steps, 0)
        XCTAssertEqual(S.stillBlend(0.25, homeIsShape: false).rest, 0.5)
        XCTAssertEqual(S.stillBlend(0, homeIsShape: true).rest, 0)
        XCTAssertEqual(S.shapeFrame(.ending, 52.5, reducedMotion: true).c, S.shapeFrame(.ending, 54.6, reducedMotion: true).c)
        func feed(_ gaps: [Double], into k: inout S.KillSwitchState, from start: Double = 0) -> Int {
            var t = start
            var at = -1
            for (i, g) in gaps.enumerated() {
                t += g
                if k.frame(gap: g, now: t, visible: true) && at < 0 { at = i }
            }
            return at
        }
        var steady = S.KillSwitchState()
        XCTAssertEqual(feed(Array(repeating: 1.0 / 120, count: 3600), into: &steady), -1)
        var stalls = S.KillSwitchState()
        let gaps = Array(repeating: 1.0 / 60, count: 60) + [0.07] + Array(repeating: 1.0 / 60, count: 60) + [0.06] + Array(repeating: 1.0 / 60, count: 60)
        XCTAssertEqual(feed(gaps, into: &stalls), 121)
        XCTAssertEqual(stalls.reason, 1)
        var hidden = S.KillSwitchState()
        XCTAssertEqual(feed(Array(repeating: 1.0 / 60, count: 60) + [4] + Array(repeating: 1.0 / 60, count: 60) + [0.07], into: &hidden), -1)
        // two pauses count only within one 10 s window: hiccups 15 s apart never latch, 2 s apart do
        var apart = S.KillSwitchState()
        XCTAssertEqual(feed(Array(repeating: 1.0 / 60, count: 60) + [0.07] + Array(repeating: 1.0 / 60, count: 15 * 60) + [0.06] + Array(repeating: 1.0 / 60, count: 60), into: &apart), -1)
        var close2 = S.KillSwitchState()
        XCTAssertEqual(feed(Array(repeating: 1.0 / 60, count: 60) + [0.07] + Array(repeating: 1.0 / 60, count: 120) + [0.06], into: &close2), 181)
        var late = S.KillSwitchState()
        XCTAssertGreaterThan(feed((0..<720).map { $0 % 40 == 39 ? 2.0 / 60 : 1.0 / 60 }, into: &late), 0)
        XCTAssertEqual(late.reason, 2)
    }

    func testTheToothKeepsEveryMoteOutAfterEveryStepAndTheShapesForm() {
        let L = S.layout(.ending, worldIndex: 0, finishes: Self.all, tier: .low)
        var s = S.initial(L, 50)
        var worst = Double.infinity
        var miss: [Double] = []
        for i in 0..<(5 * 60) {
            let t = 50 + Double(i) * S.dt
            let m = S.morph(.ending, t)
            let em = S.emitterFrames(.ending, t, worldIndex: 0, reducedMotion: false)
            let f = S.shapeFrame(.ending, t, reducedMotion: false)
            if abs(t - 54.0) < S.dt / 2 {
                for k in 0..<L.count {
                    let e = s[k].emitter
                    let q = V(em[e].x, em[e].y, em[e].z) + s[k].p * em[e].w
                    miss.append(simd_length(q - (f.c + f.r * L.shape0[k].x + f.u * L.shape0[k].y)))
                }
            }
            S.step(L, &s, env: S.Env(t0: t, emitters: em, morph: m.amount, shape: m.shape, shapeFrame: f, shapeVel: S.shapeFrameVelocity(.ending, t, reducedMotion: false), touch: [0, 0, 0, 0, 0, 0, 1, -100, 0, 0, 0, 0]))
            for k in 0..<L.count {
                let e = s[k].emitter
                worst = min(worst, S.proxy(V(em[e].x, em[e].y, em[e].z) + s[k].p * em[e].w).d)
            }
        }
        XCTAssertGreaterThan(worst, 0)
        miss.sort()
        // the smile formed: half the motes on their places, nine in ten close (a few from behind the
        // tooth still swimming round it)
        XCTAssertLessThan(miss[miss.count / 2], 0.05)
        XCTAssertLessThan(miss[miss.count * 9 / 10], 0.35)
    }

    // MARK: The Metal kernel against the CPU reference

    /// Runs `steps` steps of a part on this Mac's GPU and on the CPU reference, with a finger down
    /// and a tap, and returns the worst gap between them (places, and velocities over a step).
    func gpuAgainstCPU(_ seg: S.Segment, worldIndex wi: Int, tier: S.Tier, from: Double, steps n: Int, touch: [Double], checkOutput: Bool) throws -> Double {
        guard let device = MTLCreateSystemDefaultDevice(), let queue = device.makeCommandQueue() else {
            throw XCTSkip("no Metal device")
        }
        let library = try device.makeLibrary(source: StardustMetal.source, options: nil)
        let step = try device.makeComputePipelineState(function: library.makeFunction(name: "stardust_step")!)
        let output = try device.makeComputePipelineState(function: library.makeFunction(name: "stardust_output")!)
        let L = S.layout(seg, worldIndex: wi, finishes: Self.all, tier: tier)
        var cpu = S.initial(L, from)
        let packed = StardustMetal.state(cpu)
        let motes = StardustMetal.motes(L) { hex in SIMD3(Float((hex >> 16) & 255) / 255, Float((hex >> 8) & 255) / 255, Float(hex & 255) / 255) }
        let pos = device.makeBuffer(bytes: packed.pos, length: L.count * 16, options: .storageModeShared)!
        let vel = device.makeBuffer(bytes: packed.vel, length: L.count * 16, options: .storageModeShared)!
        let moteBuf = device.makeBuffer(bytes: motes, length: L.count * MemoryLayout<StardustMetal.Mote>.stride, options: .storageModeShared)!
        let out = device.makeBuffer(length: L.count * StardustMetal.verticesPerMote * StardustMetal.vertexStride, options: .storageModeShared)!
        var u = StardustMetal.uniforms(L)
        XCTAssertEqual(MemoryLayout<StardustMetal.Uniforms>.stride, 16 * 38)
        func f4(_ v: SIMD3<Double>, _ w: Double = 0) -> SIMD4<Float> { SIMD4(Float(v.x), Float(v.y), Float(v.z), Float(w)) }
        for i in 0..<n {
            let t = from + Double(i) * S.dt
            let m = S.morph(seg, t)
            let em = S.emitterFrames(seg, t, worldIndex: wi, reducedMotion: false)
            let f = S.shapeFrame(seg, t, reducedMotion: false)
            let fv = S.shapeFrameVelocity(seg, t, reducedMotion: false)
            S.step(L, &cpu, env: S.Env(t0: t, emitters: em, morph: m.amount, shape: m.shape, shapeFrame: f, shapeVel: fv, touch: touch))
            u.time = SIMD4(Float(t), Float(S.dt), Float(m.amount), Float(m.shape))
            u.setStep(L, t0: t)
            for e in 0..<S.Emitter.count { u.setEmitter(e, SIMD4(Float(em[e].x), Float(em[e].y), Float(em[e].z), Float(em[e].w))) }
            u.shapeC = f4(f.c); u.shapeR = f4(f.r); u.shapeU = f4(f.u)
            u.shapeCv = f4(fv.c); u.shapeRv = f4(fv.r); u.shapeUv = f4(fv.u)
            u.touch0 = SIMD4(Float(touch[0]), Float(touch[1]), Float(touch[2]), Float(touch[3]))
            u.touch1 = SIMD4(Float(touch[4]), Float(touch[5]), Float(touch[6]), Float(S.tapBurst(t, tapAt: touch[7])))
            u.touch2 = SIMD4(Float(touch[8]), Float(touch[9]), Float(touch[10]), 0)
            let cb = queue.makeCommandBuffer()!
            let enc = cb.makeComputeCommandEncoder()!
            enc.setComputePipelineState(step)
            enc.setBuffer(pos, offset: 0, index: 0)
            enc.setBuffer(vel, offset: 0, index: 1)
            enc.setBuffer(moteBuf, offset: 0, index: 2)
            enc.setBytes(&u, length: MemoryLayout<StardustMetal.Uniforms>.stride, index: 3)
            enc.dispatchThreads(MTLSize(width: L.count, height: 1, depth: 1), threadsPerThreadgroup: MTLSize(width: min(64, step.maxTotalThreadsPerThreadgroup), height: 1, depth: 1))
            enc.endEncoding()
            cb.commit()
            cb.waitUntilCompleted()
        }
        let p = pos.contents().bindMemory(to: SIMD4<Float>.self, capacity: L.count)
        let v = vel.contents().bindMemory(to: SIMD4<Float>.self, capacity: L.count)
        var worst = 0.0
        for k in 0..<L.count {
            XCTAssertEqual(Int(p[k].w + 0.5), cpu[k].emitter)
            worst = max(worst, simd_length(SIMD3<Double>(Double(p[k].x), Double(p[k].y), Double(p[k].z)) - cpu[k].p))
            worst = max(worst, simd_length(SIMD3<Double>(Double(v[k].x), Double(v[k].y), Double(v[k].z)) - cpu[k].v) * S.dt)
        }
        guard checkOutput else { return worst }
        // and the quads to draw: each mote's four corners at its place between the last two steps
        u.frame = SIMD4(Float(from + Double(n) * S.dt), 0.5, Float(from + 0.5), 0)
        for e in 0..<S.Emitter.count { u.setAlpha(e, 1) }
        let cb = queue.makeCommandBuffer()!
        let enc = cb.makeComputeCommandEncoder()!
        enc.setComputePipelineState(output)
        enc.setBuffer(pos, offset: 0, index: 0)
        enc.setBuffer(vel, offset: 0, index: 1)
        enc.setBuffer(moteBuf, offset: 0, index: 2)
        enc.setBytes(&u, length: MemoryLayout<StardustMetal.Uniforms>.stride, index: 3)
        enc.setBuffer(out, offset: 0, index: 4)
        enc.dispatchThreads(MTLSize(width: L.count, height: 1, depth: 1), threadsPerThreadgroup: MTLSize(width: min(64, output.maxTotalThreadsPerThreadgroup), height: 1, depth: 1))
        enc.endEncoding()
        cb.commit()
        cb.waitUntilCompleted()
        let o = out.contents().bindMemory(to: SIMD4<Float>.self, capacity: L.count * 8)
        let em = S.emitterFrames(seg, from + Double(n - 1) * S.dt, worldIndex: wi, reducedMotion: false)
        for k in [0, L.count / 2, L.count - 1] {
            let e = cpu[k].emitter
            let rp = S.renderPos(cpu[k].p, cpu[k].v, alpha: 0.5)
            let q = SIMD3<Double>(em[e].x, em[e].y, em[e].z) + rp * em[e].w
            for corner in 0..<4 {
                let c = o[k * 8 + corner * 2]
                XCTAssertEqual(Double(c.x), q.x, accuracy: 2e-3)
                XCTAssertEqual(Double(c.y), q.y, accuracy: 2e-3)
                XCTAssertEqual(Double(c.z), q.z, accuracy: 2e-3)
                XCTAssertGreaterThan(c.w, 0)
                // a mote taking shape grows a little
                let shaped = e == L.morphEmitter ? Double(u.time.z) : 0
                XCTAssertEqual(Double(o[k * 8 + corner * 2 + 1].x), L.size[k] * (1 + shaped * S.shapeGrow), accuracy: 1e-5)
            }
        }
        return worst
    }

    func testTheMetalKernelStepsAsTheCPUReferenceDoes() throws {
        // half a second over the prize being taken (its school's puff) and the sign forming, with a
        // finger down and a tap landing on a step's edge (decided on the CPU, as every edition does)
        let city = try gpuAgainstCPU(.city, worldIndex: 1, tier: .medium, from: 17.9, steps: 30, touch: [0, -3, 0.6, 1, 0, 1, 0, 18.1, 0.5, 0, 0, 0], checkOutput: true)
        XCTAssertLessThan(city, 1e-3)
        // the ending: the tooth's shell (its stand-ins, the keep-out, the slide round it), the smile
        // forming, the finished swarm, a drag and a tap, from 52 s to 56 s
        let ending = try gpuAgainstCPU(.ending, worldIndex: 0, tier: .medium, from: 52.0, steps: 240, touch: [0.06, -3, -0.3, 1, 0, 1, 0, 53.0, 0.6, 0, 0.2, 0], checkOutput: true)
        XCTAssertLessThan(ending, 2e-3)
        // and over the snap: the cusps' schools joining the tooth (an emitter change in the kernel)
        let snap = try gpuAgainstCPU(.ending, worldIndex: 0, tier: .low, from: 7.5, steps: 60, touch: [0, 0, 0, 0, 0, 0, 1, -100, 0, 0, 0, 0], checkOutput: false)
        XCTAssertLessThan(snap, 1e-3)
    }
}
