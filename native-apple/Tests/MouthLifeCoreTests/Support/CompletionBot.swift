import Foundation
@testable import MouthLifeCore

// A deterministic bot that plays a stage to the end by stepping the real session, used to prove
// that every city and Pulp Rescue can be finished, and to pin what that costs (steps, care
// warnings, gum irritation). Test-only. Its twin is tests/support/completionBot.ts: the same
// policy, step for step. The two sessions are twins but not bit-identical, so each edition pins
// its own numbers (tests/fixtures/controlBindings.json, session.holdBaseline).
//
// Policy, the same in both editions, at a fixed dt of 1/60 s:
// 1. Hunt intact sugar crystals first (they keep breeding cocci that dirty the enamel again).
//    Otherwise steer toward the nearest cell the brush can clean now (paintable, dirty, not
//    interdental, not under EPS armour, above its critical pH, not tender gum; refused cells are
//    never targets), plain enamel before the slow margin fissures, by walking distance over a
//    0.5 u lattice of positions HYDRA-1 fits in, with Capillary Tether-Zip edges through every
//    alley. Ties go to the lowest index. When the cell being brushed comes clean, the next is the
//    nearest cleanable cell within LOCAL_RADIUS of the brush, before a full replan. Dirty
//    interdental cells are reached by zipping through their alley, and dirty armoured cells by
//    flossing at them, once nothing the brush can clean is left in reach. The plan is redone every
//    REPLAN_STEPS steps, or sooner when the zip it waits on fires.
// 2. Floss when a target is in range: a planned zip from its mouth, an intact sugar crystal,
//    a mutans coccus or a biofilm bridge within reach, or an armoured cell it was sent to crack.
// 3. Surge whenever the meter is full.
// 4. Scan whenever it is off cooldown.
// The bot always steers at full speed while it has a target, so "moving" holds on every step it
// wants to brush; hold mode feeds scrubHeld = true exactly then. A run "completes" only when it is
// won: Pulp Rescue can also end by running out of time, which is a loss.

let botDt: Double = 1.0 / 60.0
private let lattice: Double = 0.5
private let replanSteps = 10
private let brushReach: Double = 1.25 // a cell counts as reachable from a lattice node this close to it
private let flossReach: Double = GameConfig.flossLength - 0.6
private let zipEdgeCost = 4
private let arrive: Double = 0.3
private let localRadius: Double = 2 // after a cell comes clean, the next is picked this close to the brush

/// What the bot wants on one step; turned into a session command by the scrub mode under test.
struct BotIntent {
    var moveX: Double = 0
    var moveZ: Double = 0
    var aimWorldPos: Vec2? = nil
    var fireFloss = false
    var fireRinse = false
    var fireDisclose = false
}

/// Turns the bot's intent into the session command; the session is read-only context (the zip, the meter).
typealias BotCommandFor = (BotIntent, WorldSession) -> SessionInputCommand

/// Optional hooks (2.6a): `prepare` runs once the stage is loaded, before the first step (a targeted
/// state, event listeners on `session.events`); `afterStep` runs after each step with the number of
/// steps taken.
struct BotHooks {
    var prepare: ((WorldSession) -> Void)? = nil
    var afterStep: ((WorldSession, Int) -> Void)? = nil
}

/// Hold mode: the scrub button is held exactly while the bot steers.
let holdCommand: BotCommandFor = { intent, _ in
    SessionInputCommand(
        moveX: intent.moveX,
        moveZ: intent.moveZ,
        scrubHeld: intent.moveX != 0 || intent.moveZ != 0,
        aimWorldPos: intent.aimWorldPos,
        fireFlossRequested: intent.fireFloss,
        fireRinseRequested: intent.fireRinse,
        fireDiscloseRequested: intent.fireDisclose
    )
}

struct BotRun: Equatable {
    var id: String
    var won: Bool
    var steps: Int
    var careBonus: Int
    var careWarnings: Int
    var gumIrritationTotal: Double
    var cleanPct: Double
}

private struct ZipEdge { var from: Int; var to: Int; var exit: Vec2 }

private enum Goal {
    case crystal(Vec2)
    case brush(Int)
    case zip(Int)
    case crack(Int)
}

func runCompletionBot(
    _ cart: WorldCartridge,
    mode: ActivePlayMode,
    commandFor: BotCommandFor,
    maxSteps: Int,
    hooks: BotHooks = BotHooks()
) -> BotRun {
    let save = SaveSystem.createDefaultSave(nowEpochMs: 1_700_000_000_000)
    let session = WorldSession(cartridge: cart, save: save, mode: mode, events: EventBus())
    hooks.prepare?(session)

    // Lattice of positions HYDRA-1 fits in (the walls the session collides with, gum included).
    let nx = Int(floor(cart.worldWidth / lattice))
    let nz = Int(floor(cart.worldDepth / lattice))
    let nodeCount = nx * nz
    func nodeX(_ n: Int) -> Double { (Double(n % nx) + 0.5) * lattice }
    func nodeZ(_ n: Int) -> Double { (Double(n / nx) + 0.5) * lattice }
    let walls = session.allCollisionWalls
    let r = GameConfig.probeRadius
    var walkable = [Bool](repeating: false, count: nodeCount)
    for n in 0..<nodeCount {
        let x = nodeX(n)
        let z = nodeZ(n)
        if x < r || z < r || x > cart.worldWidth - r || z > cart.worldDepth - r { continue }
        if !walls.contains(where: { circleIntersectsAABB(cx: x, cz: z, radius: r, box: $0) }) { walkable[n] = true }
    }
    func nearestNode(_ x: Double, _ z: Double, _ maxDist: Double) -> Int {
        let cx = Int(floor(x / lattice))
        let cz = Int(floor(z / lattice))
        let rings = Int(ceil(maxDist / lattice)) + 1
        var best = -1
        var bestD = maxDist * maxDist
        for dz in -rings...rings {
            for dx in -rings...rings {
                let ix = cx + dx
                let iz = cz + dz
                if ix < 0 || iz < 0 || ix >= nx || iz >= nz { continue }
                let n = iz * nx + ix
                if !walkable[n] { continue }
                let ddx = nodeX(n) - x
                let ddz = nodeZ(n) - z
                let d = ddx * ddx + ddz * ddz
                if d < bestD || (d == bestD && n < best) { bestD = d; best = n }
            }
        }
        return best
    }

    // Zip edges: from every walkable node the session would start a zip from, to the exit's node.
    let alleys = cart.interdentalAlleys
    var zipEdges: [ZipEdge] = []
    var zipsFrom = [[Int]](repeating: [], count: nodeCount)
    var alleyMouths = [[Int]](repeating: [], count: alleys.count) // zip edge indices per alley
    for (ai, alley) in alleys.enumerated() {
        for (entry, exit) in [(alley.endpointA, alley.endpointB), (alley.endpointB, alley.endpointA)] {
            let to = nearestNode(exit.x, exit.z, 1.5)
            if to < 0 { continue }
            for n in 0..<nodeCount where walkable[n] {
                let x = nodeX(n)
                let z = nodeZ(n)
                if hypot(x - entry.x, z - entry.z) > GameConfig.flossZipEntryDist - 0.2 { continue }
                guard let start = tryStartCapillaryZip(
                    probePos: Vec2(x: x, z: z),
                    aimDir: Vec2(x: exit.x - x, z: exit.z - z),
                    alleys: alleys,
                    allWalls: cart.wallBoxes
                ), start.alley.id == alley.id else { continue }
                let e = zipEdges.count
                zipEdges.append(ZipEdge(from: n, to: to, exit: exit))
                zipsFrom[n].append(e)
                alleyMouths[ai].append(e)
            }
        }
    }

    // Each grid cell's lattice node for the brush, and each interdental cell's alley.
    let grid = session.grid
    let gridW = grid.gridW
    let gridH = grid.gridH
    let cellCount = gridW * gridH
    let cs = GameConfig.cellSize
    func cellPos(_ c: Int) -> Vec2 { Vec2(x: (Double(c % gridW) + 0.5) * cs, z: (Double(c / gridW) + 0.5) * cs) }
    var cellNode = [Int](repeating: -1, count: cellCount)
    var cellAlley = [Int](repeating: -1, count: cellCount)
    for c in 0..<cellCount {
        let f = grid.flags[c]
        if !f.contains(.paintable) { continue }
        let p = cellPos(c)
        cellNode[c] = nearestNode(p.x, p.z, brushReach)
        if f.contains(.interdental) {
            var best = -1
            var bestD = Double.infinity
            for (ai, a) in alleys.enumerated() {
                let d = distToSegment(p.x, p.z, a.endpointA, a.endpointB)
                if d < bestD { bestD = d; best = ai }
            }
            cellAlley[c] = best
        }
    }

    var dist = [Int](repeating: -1, count: nodeCount)
    var parent = [Int](repeating: -1, count: nodeCount) // node index, or -(edge + 2) for a zip edge
    // Breadth-first with zip edges of fixed cost (a bucket queue keeps it exact and deterministic).
    func plan(_ startNode: Int) {
        for i in 0..<nodeCount { dist[i] = -1; parent[i] = -1 }
        var buckets: [[Int]] = []
        func push(_ n: Int, _ d: Int, _ p: Int) {
            if dist[n] != -1 && dist[n] <= d { return }
            dist[n] = d
            parent[n] = p
            while buckets.count <= d { buckets.append([]) }
            buckets[d].append(n)
        }
        push(startNode, 0, -1)
        var d = 0
        while d < buckets.count {
            var i = 0
            while i < buckets[d].count {
                let n = buckets[d][i]
                i += 1
                if dist[n] != d { continue }
                let ix = n % nx
                let iz = n / nx
                if ix + 1 < nx && walkable[n + 1] { push(n + 1, d + 1, n) }
                if ix > 0 && walkable[n - 1] { push(n - 1, d + 1, n) }
                if iz + 1 < nz && walkable[n + nx] { push(n + nx, d + 1, n) }
                if iz > 0 && walkable[n - nx] { push(n - nx, d + 1, n) }
                for e in zipsFrom[n] { push(zipEdges[e].to, d + zipEdgeCost, -(e + 2)) }
            }
            d += 1
        }
    }

    func cleanableNow(_ c: Int) -> Bool {
        let f = grid.flags[c]
        if !f.contains(.paintable) || f.contains(.interdental) || f.contains(.epsArmor) { return false }
        if grid.density[c] <= GameConfig.cleanThreshold { return false }
        let critical = f.contains(.fluorideSealed) ? GameConfig.criticalPhFluorapatite : GameConfig.criticalPhHydroxyapatite
        if session.chemistry.cellPh(at: c) < critical { return false }
        if f.contains(.sulcus) && session.sulcusIrritationRate > 0
            && session.chemistry.gumIrritationCell(at: c) >= GameConfig.gumTenderThreshold { return false }
        return true
    }
    func districtOpen(_ c: Int) -> Bool {
        if mode == .pulpRescue { return true }
        let di = grid.districtIdxMap[c]
        return di >= 0 && (di >= session.sealedDistricts.count || !session.sealedDistricts[di])
    }

    // The current plan.
    var goal: Goal? = nil
    var path: [Int] = [] // nodes from the probe's node to the goal's node
    var pathZip = -1 // zip edge the path waits on at its end (-1 none)

    func choose(_ startNode: Int) {
        plan(startNode)
        goal = nil
        var bestCost = Int.max
        var bestNode = -1
        // 0. smash a sugar crystal first: they keep breeding cocci that dirty the enamel again
        for cr in session.sucroseCrystals where cr.intact {
            let n = nearestNode(cr.pos.x, cr.pos.z, flossReach - 1)
            if n < 0 || dist[n] < 0 || dist[n] >= bestCost { continue }
            bestCost = dist[n]
            bestNode = n
            goal = .crystal(cr.pos)
        }
        // 1. brush: plain enamel first, then the slow margin fissures
        for margins in [false, true] {
            if goal != nil { break }
            for c in 0..<cellCount {
                let n = cellNode[c]
                if n < 0 || dist[n] < 0 || dist[n] >= bestCost { continue }
                if grid.flags[c].contains(.marginFissure) != margins { continue }
                if !districtOpen(c) || !cleanableNow(c) { continue }
                bestCost = dist[n]
                bestNode = n
                goal = .brush(c)
            }
        }
        if goal == nil {
            // 2. zip through an alley holding dirty interdental cells
            var dirtyAlley = [Bool](repeating: false, count: alleys.count)
            for c in 0..<cellCount where cellAlley[c] >= 0 && grid.density[c] > GameConfig.cleanThreshold && districtOpen(c) {
                dirtyAlley[cellAlley[c]] = true
            }
            for ai in 0..<dirtyAlley.count where dirtyAlley[ai] {
                for e in alleyMouths[ai] {
                    let n = zipEdges[e].from
                    if dist[n] < 0 || dist[n] >= bestCost { continue }
                    bestCost = dist[n]
                    bestNode = n
                    goal = .zip(e)
                }
            }
        }
        if goal == nil {
            // 3. crack armour: a reachable node within floss reach of a dirty armoured cell
            for c in 0..<cellCount {
                if !grid.flags[c].contains(.epsArmor) || !districtOpen(c) { continue }
                let p = cellPos(c)
                let n = nearestNode(p.x, p.z, flossReach)
                if n < 0 || dist[n] < 0 || dist[n] >= bestCost { continue }
                bestCost = dist[n]
                bestNode = n
                goal = .crack(c)
            }
        }
        path = []
        if case .zip(let e)? = goal { pathZip = e } else { pathZip = -1 }
        if bestNode < 0 { return }
        // Walk parents back to the start; stop at the first zip so the bot zips, then replans.
        var rev: [Int] = []
        var n = bestNode
        while n != startNode && n >= 0 {
            let p = parent[n]
            if p <= -2 {
                let e = -p - 2
                rev.removeAll()
                pathZip = e
                n = zipEdges[e].from
                continue
            }
            rev.append(n)
            n = p
        }
        path = rev.reversed()
    }

    // The nearest brushable cell within localRadius of a point (plain enamel before margins).
    func nearestLocalCell(_ x: Double, _ z: Double) -> Int {
        let rr = Int(ceil(localRadius / cs))
        let gx0 = Int(floor(x / cs))
        let gz0 = Int(floor(z / cs))
        for margins in [false, true] {
            var best = -1
            var bestD = localRadius * localRadius
            let gzLo = max(0, gz0 - rr), gzHi = min(gridH - 1, gz0 + rr)
            let gxLo = max(0, gx0 - rr), gxHi = min(gridW - 1, gx0 + rr)
            if gzLo <= gzHi && gxLo <= gxHi {
                for gz in gzLo...gzHi {
                    for gx in gxLo...gxHi {
                        let c = gz * gridW + gx
                        if cellNode[c] < 0 { continue }
                        if grid.flags[c].contains(.marginFissure) != margins { continue }
                        if !districtOpen(c) || !cleanableNow(c) { continue }
                        let ddx = (Double(gx) + 0.5) * cs - x
                        let ddz = (Double(gz) + 0.5) * cs - z
                        let d = ddx * ddx + ddz * ddz
                        if d < bestD { bestD = d; best = c }
                    }
                }
            }
            if best >= 0 { return best }
        }
        return -1
    }

    var steps = 0
    var lastMoveX: Double = 1
    var lastMoveZ: Double = 0
    while session.missionWon == nil && steps < maxSteps {
        let p = session.probePos
        var intent = BotIntent()
        if session.probeZip == nil {
            if steps % replanSteps == 0 || goal == nil {
                let start = nearestNode(p.x, p.z, 3)
                if start >= 0 { choose(start) }
            }
            // The cell being brushed came clean: take the nearest one around the brush, or replan.
            if case .brush(let cell)? = goal, path.isEmpty, !cleanableNow(cell) {
                let near = nearestLocalCell(p.x, p.z)
                if near >= 0 {
                    goal = .brush(near)
                } else {
                    let start = nearestNode(p.x, p.z, 3)
                    if start >= 0 { choose(start) }
                }
            }
            // Drop the path nodes already reached.
            while let first = path.first, hypot(nodeX(first) - p.x, nodeZ(first) - p.z) <= arrive { path.removeFirst() }
            var target: Vec2? = nil
            if let first = path.first {
                target = Vec2(x: nodeX(first), z: nodeZ(first))
            } else if pathZip >= 0 {
                // At the zip's mouth: floss toward the exit.
                let e = zipEdges[pathZip]
                let fx = nodeX(e.from)
                let fz = nodeZ(e.from)
                if hypot(fx - p.x, fz - p.z) > arrive {
                    target = Vec2(x: fx, z: fz)
                } else if session.flossCooldown <= 0 {
                    intent.fireFloss = true
                    intent.aimWorldPos = e.exit
                    goal = nil
                    pathZip = -1
                }
            } else {
                switch goal {
                case .brush(let cell)?:
                    target = cellPos(cell)
                case .crystal(let pos)?:
                    target = pos
                case .crack(let cell)? where session.flossCooldown <= 0:
                    intent.fireFloss = true
                    intent.aimWorldPos = cellPos(cell)
                    goal = nil
                default:
                    break
                }
            }
            if let target {
                let dx = target.x - p.x
                let dz = target.z - p.z
                let len = hypot(dx, dz)
                if len > 1e-6 {
                    lastMoveX = dx / len
                    lastMoveZ = dz / len
                }
                intent.moveX = lastMoveX
                intent.moveZ = lastMoveZ
            }
            // Floss a crystal, coccus or bridge in reach (never while waiting on a zip or cracking).
            if !intent.fireFloss && session.flossCooldown <= 0 && pathZip < 0, let t = flossTargetInReach(session, p) {
                intent.fireFloss = true
                intent.aimWorldPos = t
            }
        }
        intent.fireRinse = session.surgeMeter >= GameConfig.surgeMax
        intent.fireDisclose = session.discloseCooldown <= 0
        session.step(dt: botDt, input: commandFor(intent, session))
        steps += 1
        hooks.afterStep?(session, steps)
    }

    let breakdown = session.scoring.evaluateBreakdown(
        worldCleanRatio: session.grid.worldCleanRatio,
        sitesTotal: session.sites.count,
        elapsedSec: session.elapsedSec,
        parTimeSec: cart.parTimeSec
    )
    var gum: Double = 0
    for v in session.chemistry.gumIrritation { gum += Double(v) }
    let warnings = session.scoring.acidWarnings + session.scoring.gumWarnings
    return BotRun(
        id: cart.id,
        won: session.missionWon == true,
        steps: steps,
        careBonus: max(0, 250 - warnings * 25), // ScoringEngine's care rule
        careWarnings: warnings,
        gumIrritationTotal: (gum * 1000).rounded() / 1000,
        cleanPct: Double(breakdown.cleanlinessPct)
    )
}

private func flossTargetInReach(_ session: WorldSession, _ p: Vec2) -> Vec2? {
    var best: Vec2? = nil
    var bestD = flossReach
    for c in session.sucroseCrystals where c.intact {
        let d = hypot(c.pos.x - p.x, c.pos.z - p.z)
        if d < bestD && d > 0.1 { bestD = d; best = c.pos }
    }
    for m in session.mutans {
        let d = hypot(m.pos.x - p.x, m.pos.z - p.z)
        if d < bestD && d > 0.1 { bestD = d; best = m.pos }
    }
    for b in session.bridges where b.intact {
        let m = Vec2(x: (b.a.x + b.b.x) * 0.5, z: (b.a.z + b.b.z) * 0.5)
        let d = hypot(m.x - p.x, m.z - p.z)
        if d < bestD && d > 0.1 { bestD = d; best = m }
    }
    return best
}

private func distToSegment(_ x: Double, _ z: Double, _ a: Vec2, _ b: Vec2) -> Double {
    let vx = b.x - a.x
    let vz = b.z - a.z
    let l2 = vx * vx + vz * vz
    let t = l2 > 0 ? max(0, min(1, ((x - a.x) * vx + (z - a.z) * vz) / l2)) : 0
    return hypot(x - (a.x + vx * t), z - (a.z + vz * t))
}
