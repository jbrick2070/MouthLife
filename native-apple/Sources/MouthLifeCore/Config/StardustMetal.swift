import Foundation
import simd

/// The GPU half of StardustSim: the Metal kernel the app runs (`source`), the records it reads, and
/// how they are packed. It lives beside the CPU reference so `swift test` can compile it on the
/// Mac's GPU and check it step for step against `StardustSim.step` (StardustSimTests).
///
/// Buffers: `pos` and `vel` (float4 per mote: position and its emitter, velocity), the motes'
/// fixed records (`Mote`, six float4 each, built once), the frame's `Uniforms` (one plain struct,
/// copied in with setBytes: nothing boxed), and the output: four vertices per mote (a camera-facing
/// quad), each (x, y, z, brightness) then (size, r, g, b), in the molar's units: SceneKit reads the
/// place as the vertex, (brightness, size) as a texture coordinate and the colour as the colour.
public enum StardustMetal {
    /// Bytes per output vertex, and vertices per mote.
    public static let vertexStride = 32
    public static let verticesPerMote = 4

    /// One mote's fixed record: (axis, u1), (speed, home, join, joinCue), (shape0, shape1),
    /// (tint, size), (shape colour 0, brightness), (shape colour 1, twinkle phase). Colours linear.
    public struct Mote {
        public var a = SIMD4<Float>()
        public var b = SIMD4<Float>()
        public var c = SIMD4<Float>()
        public var d = SIMD4<Float>()
        public var e = SIMD4<Float>()
        public var f = SIMD4<Float>()
        public init() {}
    }

    /// The frame's numbers (the kernel's `Uniforms`, field for field).
    public struct Uniforms {
        /// t0 (the step's start), dt, the shape's amount, which shape (0 or 1).
        public var time = SIMD4<Float>()
        /// The simulation's time, how far into the next step (alpha), the twinkle's clock, 0.
        public var frame = SIMD4<Float>()
        /// Motes, the emitter that takes shape, 0, 0.
        public var counts = SIMD4<Float>()
        /// The finger's ray (origin, active), (direction, this step's tap burst: StardustSim.tapBurst), (velocity, 0).
        public var touch0 = SIMD4<Float>(0, 0, 0, 0)
        public var touch1 = SIMD4<Float>(0, 0, 1, 0)
        public var touch2 = SIMD4<Float>()
        public var shapeC = SIMD4<Float>()
        public var shapeR = SIMD4<Float>()
        public var shapeU = SIMD4<Float>()
        /// How fast the shape's middle, right and up move (molar units a second).
        public var shapeCv = SIMD4<Float>()
        public var shapeRv = SIMD4<Float>()
        public var shapeUv = SIMD4<Float>()
        /// Per emitter (0...3, 4...7): whether its motes have joined their next emitter by the step's end (0 or 1).
        public var joinedA = SIMD4<Float>()
        public var joinedB = SIMD4<Float>()
        /// Per emitter: (x, y, z, scale); (rMin, rMax, sMin, sMax); (kind, keep out, seat crossed this step, brightness).
        public var emitter = (SIMD4<Float>(), SIMD4<Float>(), SIMD4<Float>(), SIMD4<Float>(), SIMD4<Float>(), SIMD4<Float>(), SIMD4<Float>(), SIMD4<Float>())
        public var role = (SIMD4<Float>(), SIMD4<Float>(), SIMD4<Float>(), SIMD4<Float>(), SIMD4<Float>(), SIMD4<Float>(), SIMD4<Float>(), SIMD4<Float>())
        public var flags = (SIMD4<Float>(), SIMD4<Float>(), SIMD4<Float>(), SIMD4<Float>(), SIMD4<Float>(), SIMD4<Float>(), SIMD4<Float>(), SIMD4<Float>())
        public init() {}

        /// Writes emitter i's frame (no allocation).
        public mutating func setEmitter(_ i: Int, _ v: SIMD4<Float>) {
            withUnsafeMutableBytes(of: &emitter) { $0.storeBytes(of: v, toByteOffset: i * 16, as: SIMD4<Float>.self) }
        }

        public mutating func setRole(_ i: Int, _ v: SIMD4<Float>) {
            withUnsafeMutableBytes(of: &role) { $0.storeBytes(of: v, toByteOffset: i * 16, as: SIMD4<Float>.self) }
        }

        public mutating func setFlags(_ i: Int, _ v: SIMD4<Float>) {
            withUnsafeMutableBytes(of: &flags) { $0.storeBytes(of: v, toByteOffset: i * 16, as: SIMD4<Float>.self) }
        }

        /// The step from t0: its time, and each emitter's seat and join, decided in double precision
        /// (StardustSim.stepFlags), so the GPU crosses a cue on the same step as the CPU reference.
        public mutating func setStep(_ L: StardustSim.Layout, t0: Double) {
            time.x = Float(t0)
            let t1 = t0 + StardustSim.dt
            withUnsafeMutableBytes(of: &flags) { raw in
                for e in 0..<StardustSim.Emitter.count {
                    raw.storeBytes(of: StardustSim.crossed(L.seats[e], t0, t1) ? Float(1) : 0, toByteOffset: e * 16 + 8, as: Float.self)
                }
            }
            for e in 0..<StardustSim.Emitter.count {
                let j: Float = L.joinOf[e] >= 0 && L.joinCueOf[e] <= t1 ? 1 : 0
                if e < 4 { joinedA[e] = j } else { joinedB[e - 4] = j }
            }
        }

        /// Sets emitter i's brightness (the w of its flags).
        public mutating func setAlpha(_ i: Int, _ a: Float) {
            withUnsafeMutableBytes(of: &flags) { $0.storeBytes(of: a, toByteOffset: i * 16 + 12, as: Float.self) }
        }
    }

    /// The motes' fixed records for a layout; `linear` turns an sRGB colour into linear light.
    public static func motes(_ L: StardustSim.Layout, linear: (UInt32) -> SIMD3<Float>) -> [Mote] {
        (0..<L.count).map { k in
            var m = Mote()
            let a = L.axis[k]
            m.a = SIMD4(Float(a.x), Float(a.y), Float(a.z), Float(L.u1[k]))
            m.b = SIMD4(Float(L.speed[k]), Float(L.home[k]), Float(L.join[k]), Float(L.joinCue[k]))
            m.c = SIMD4(Float(L.shape0[k].x), Float(L.shape0[k].y), Float(L.shape1[k].x), Float(L.shape1[k].y))
            let tint = linear(CityFinale.Stardust.colors[L.tint[k]])
            m.d = SIMD4(tint.x, tint.y, tint.z, Float(L.size[k]))
            let c0 = linear(L.shapeColor0[k])
            let c1 = linear(L.shapeColor1[k])
            m.e = SIMD4(c0.x, c0.y, c0.z, Float(L.alpha[k]))
            m.f = SIMD4(c1.x, c1.y, c1.z, Float(L.twinkle[k]))
            return m
        }
    }

    /// The layout's fixed per-emitter numbers (roles, keep-out, seats) and the count.
    public static func uniforms(_ L: StardustSim.Layout) -> Uniforms {
        var u = Uniforms()
        u.time = SIMD4(0, Float(StardustSim.dt), 0, 0)
        u.counts = SIMD4(Float(L.count), Float(L.morphEmitter), 0, 0)
        for e in 0..<StardustSim.Emitter.count {
            let r = L.roles[e] >= 0 ? StardustSim.roles[L.roles[e]] : StardustSim.roles[0]
            u.setRole(e, SIMD4(Float(r.rMin), Float(r.rMax), Float(r.sMin), Float(r.sMax)))
            u.setFlags(e, SIMD4(Float(r.kind), Float(L.keepOut[e]), 0, 0))
        }
        return u
    }

    /// Initial pos/vel records from the CPU's resting pose.
    public static func state(_ s: [StardustSim.State]) -> (pos: [SIMD4<Float>], vel: [SIMD4<Float>]) {
        (
            s.map { SIMD4(Float($0.p.x), Float($0.p.y), Float($0.p.z), Float($0.emitter)) },
            s.map { SIMD4(Float($0.v.x), Float($0.v.y), Float($0.v.z), 0) }
        )
    }

    private static func f(_ v: Double) -> String { String(format: "%.6f", v) }

    private static var proxyTable: String {
        let c = StardustSim.proxies.map { "float4(\(f($0.c.x)), \(f($0.c.y)), \(f($0.c.z)), 0.0)" }.joined(separator: ", ")
        let r = StardustSim.proxies.map { "float4(\(f($0.r.x)), \(f($0.r.y)), \(f($0.r.z)), 0.0)" }.joined(separator: ", ")
        return "constant float4 PROXY_C[\(StardustSim.proxies.count)] = { \(c) };\nconstant float4 PROXY_R[\(StardustSim.proxies.count)] = { \(r) };"
    }

    private static var curlBody: String {
        typealias C = StardustSim.Curl
        return (0..<2).map { o in
            let af = f(C.amp[o] * C.freq[o]), fr = f(C.freq[o]), w = f(C.rate[o]), p = C.phase[o].map(f)
            return """
                c.x += \(af) * (-sin(\(fr) * q.y + \(p[5])) - cos(\(fr) * q.z + \(w) * t + \(p[2])));
                c.y += \(af) * (-sin(\(fr) * q.z + \(p[1])) - cos(\(fr) * q.x + \(w) * t + \(p[4])));
                c.z += \(af) * (-sin(\(fr) * q.x + \(p[3])) - cos(\(fr) * q.y + \(w) * t + \(p[0])));
            """
        }.joined(separator: "\n")
    }

    /// The kernels: `stardust_step` (one fixed step, in place) and `stardust_output` (the quads to
    /// draw, between the last two steps). The same law as StardustSim.step and the web's GLSL.
    public static var source: String {
        typealias S = StardustSim
        typealias T = S.Touch
        return """
        #include <metal_stdlib>
        using namespace metal;

        struct Uniforms {
            float4 time; float4 frame; float4 counts;
            float4 touch0; float4 touch1; float4 touch2;
            float4 shapeC; float4 shapeR; float4 shapeU;
            float4 shapeCv; float4 shapeRv; float4 shapeUv;
            float4 joinedA; float4 joinedB;
            float4 emitter[8]; float4 role[8]; float4 flags[8];
        };
        struct Mote { float4 a; float4 b; float4 c; float4 d; float4 e; float4 f; };

        \(proxyTable)

        static float4 proxy(float3 q) {
            float best = 1e9; float3 bn = float3(0.0, 0.0, 1.0);
            for (int i = 0; i < \(S.proxies.count); i++) {
                float3 a = (q - PROXY_C[i].xyz) / PROXY_R[i].xyz;
                float3 b = a / PROXY_R[i].xyz;
                float k0 = sqrt(dot(a, a));
                float k1 = sqrt(dot(b, b));
                float d; float3 n = float3(0.0, 0.0, 1.0);
                if (k1 < 1e-6) { d = -min(PROXY_R[i].x, min(PROXY_R[i].y, PROXY_R[i].z)); }
                else { d = k0 * (k0 - 1.0) / k1; n = b / k1; }
                if (d < best) { best = d; bn = n; }
            }
            return float4(best, bn);
        }

        static float3 curl(float3 q, float t) {
            float3 c = float3(0.0);
        \(curlBody)
            return c;
        }

        static float3 touchAccel(float3 q, float3 w, constant Uniforms& u) {
            bool active = u.touch0.w > 0.5;
            float burst = u.touch1.w;
            if (!active && burst <= 0.0) { return float3(0.0); }
            float3 p = q - u.touch0.xyz;
            float3 d = u.touch1.xyz;
            float3 rv = p - d * dot(p, d);
            float r = sqrt(dot(rv, rv));
            float inv = r > 1e-5 ? 1.0 / r : 0.0;
            float3 a = float3(0.0);
            if (active) {
                if (r < \(f(T.repelRadius))) { float f = 1.0 - (r / \(f(T.repelRadius))) * (r / \(f(T.repelRadius))); a += rv * (\(f(T.repel)) * f * f * inv); }
                if (r < \(f(T.dragRadius))) { float f = 1.0 - (r / \(f(T.dragRadius))) * (r / \(f(T.dragRadius))); a += (u.touch2.xyz - w) * (\(f(T.drag)) * f * f); }
            }
            if (burst > 0.0 && r < \(f(T.burstRadius))) {
                float f = 1.0 - (r / \(f(T.burstRadius))) * (r / \(f(T.burstRadius)));
                a += rv * (\(f(T.burst)) * burst * f * f * inv);
            }
            float m = sqrt(dot(a, a));
            return m > \(f(T.maxAccel)) ? a * (\(f(T.maxAccel)) / m) : a;
        }

        static int emitterNow(constant Mote& m, constant Uniforms& u) {
            int home = int(m.b.y + 0.5);
            float joined = home < 4 ? u.joinedA[home] : u.joinedB[home - 4];
            return (m.b.z >= 0.0 && joined > 0.5) ? int(m.b.z + 0.5) : home;
        }

        kernel void stardust_step(device float4* pos [[buffer(0)]], device float4* vel [[buffer(1)]],
                                  constant Mote* motes [[buffer(2)]], constant Uniforms& u [[buffer(3)]],
                                  uint k [[thread_position_in_grid]]) {
            if (k >= uint(u.counts.x)) { return; }
            constant Mote& m = motes[k];
            float t0 = u.time.x;
            float dt = u.time.y;
            float3 p = pos[k].xyz;
            float3 v = vel[k].xyz;
            int e = int(pos[k].w + 0.5);
            int want = emitterNow(m, u);
            if (want != e) {
                float s0 = u.emitter[e].w; float s1 = u.emitter[want].w;
                p = (u.emitter[e].xyz + p * s0 - u.emitter[want].xyz) / s1;
                v *= s0 / s1;
                e = want;
            }
            float3 c = u.emitter[e].xyz;
            float sc = u.emitter[e].w;
            float4 role = u.role[e];
            float4 flags = u.flags[e];
            float3 q = c + p * sc;
            float R = role.x + (role.y - role.x) * m.a.w;
            float3 n; float off;
            float4 near = (flags.x > 0.5 || flags.y > 0.5) ? proxy(q) : float4(1e9, 0.0, 0.0, 1.0);
            if (flags.x < 0.5) {
                float d = sqrt(dot(p, p));
                n = d > 1e-6 ? p / d : float3(1.0, 0.0, 0.0);
                off = d - R;
            } else {
                n = near.yzw;
                off = (near.x - R) / sc;
            }
            if (flags.z > 0.5) { v += n * \(f(S.seat)); }
            float vn = dot(v, n);
            float3 a = n * (-\(f(S.shellK)) * off) - n * (\(f(S.shellDamping)) * vn);
            float3 ax = m.a.xyz;
            float3 tg = float3(ax.y * n.z - ax.z * n.y, ax.z * n.x - ax.x * n.z, ax.x * n.y - ax.y * n.x);
            float tl = sqrt(dot(tg, tg));
            bool swims = tl > 1e-3;
            if (swims) {
                tg /= tl;
                float target = (role.w - (role.w - role.z) * m.a.w) * m.b.x;
                a += tg * (\(f(S.orbitK)) * (target - dot(v, tg)));
            }
            a += curl(q, t0) - v * \(f(S.damping));
            a += touchAccel(q, v * sc, u) / sc;
            float mo = u.time.z;
            if (e == int(u.counts.y + 0.5) && mo > 0.0) {
                float2 sh = u.time.w > 0.5 ? m.c.zw : m.c.xy;
                float3 g = u.shapeC.xyz + u.shapeR.xyz * sh.x + u.shapeU.xyz * sh.y;
                float3 gv = u.shapeCv.xyz + u.shapeRv.xyz * sh.x + u.shapeUv.xyz * sh.y;
                float3 mm = ((g - q) * \(f(S.morphK)) + (gv - v * sc) * \(f(S.morphDamping))) / sc;
                if (flags.y > 0.5 && near.x < \(f(S.keepOutMargin + S.slideBand))) {
                    float inward = dot(mm, near.yzw);
                    if (inward < 0.0) {
                        float mag = sqrt(dot(mm, mm));
                        float3 side = mm - near.yzw * inward;
                        float sl = sqrt(dot(side, side));
                        if (sl > 1e-4) { side *= mag / sl; } else if (swims) { side = tg * mag; }
                        mm = side;
                    }
                }
                a = a * (1.0 - mo) + mm * mo;
            }
            v += a * dt;
            float speed = sqrt(dot(v, v)) * sc;
            if (speed > \(f(S.maxSpeed))) { v *= \(f(S.maxSpeed)) / speed; }
            p += v * dt;
            if (flags.y > 0.5) {
                float3 w = c + p * sc;
                float4 pr = proxy(w);
                if (pr.x < \(f(S.keepOutMargin))) {
                    float corr = min(\(f(S.keepOutMargin)) - pr.x, \(f(S.keepOutMaxCorrection)));
                    p = (w + pr.yzw * corr - c) / sc;
                    float inward = dot(v, pr.yzw);
                    if (inward < 0.0) { v -= pr.yzw * inward; }
                }
            }
            float r = sqrt(dot(p, p));
            if (r > \(f(S.maxRadius))) {
                p *= \(f(S.maxRadius)) / r;
                float outward = dot(v, p) / \(f(S.maxRadius));
                if (outward > 0.0) { v -= p * (outward / \(f(S.maxRadius))); }
            }
            pos[k] = float4(p, float(e));
            vel[k] = float4(v, 0.0);
        }

        kernel void stardust_output(device const float4* pos [[buffer(0)]], device const float4* vel [[buffer(1)]],
                                    constant Mote* motes [[buffer(2)]], constant Uniforms& u [[buffer(3)]],
                                    device float4* out [[buffer(4)]], uint k [[thread_position_in_grid]]) {
            if (k >= uint(u.counts.x)) { return; }
            constant Mote& m = motes[k];
            int e = int(pos[k].w + 0.5);
            float3 p = pos[k].xyz + vel[k].xyz * (u.time.y * (u.frame.y - 1.0));
            float3 q = u.emitter[e].xyz + p * u.emitter[e].w;
            float s = sin(\(f(CityFinale.Stardust.twinkleRate)) * u.frame.z + m.f.w);
            float alpha = u.flags[int(m.b.y + 0.5)].w * m.e.w * (0.55 + 0.45 * s * s);
            float shaped = (e == int(u.counts.y + 0.5)) ? u.time.z : 0.0;
            float3 shapeColor = u.time.w > 0.5 ? m.f.xyz : m.e.xyz;
            float3 color = mix(m.d.xyz, shapeColor, shaped * \(f(S.shapeTint)));
            float size = m.d.w * (1.0 + shaped * \(f(S.shapeGrow)));
            for (uint i = 0; i < 4; i++) {
                out[k * 8 + i * 2] = float4(q, alpha);
                out[k * 8 + i * 2 + 1] = float4(size, color);
            }
        }
        """
    }
}
