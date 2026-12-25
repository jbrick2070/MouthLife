import Foundation
import ImageIO
import MouthLifeCore
import SceneKit
import simd

/// The Earth under Station Aurora in its ending: a real curved planet with a lit edge, in place of the drawing's flat
/// one (the camera flies close along the station). It is centred on the axis the skyline bends round, so its edge stays
/// level while the camera goes round it. Twin of the browser's `finaleEarth.ts` (tests/finaleModels.test.ts compares
/// the numbers); the picture is the same one.
enum FinaleEarth {
    static let radius: Double = 90
    /// Its middle: on the skyline's axis, far below.
    static let center = SIMD3<Double>(0, -92, -70)
    /// How much of it is made: the cap the camera can ever see (degrees from its top).
    static let capDeg: Double = 64
    /// The picture lies flat on it from above, this many units wide and deep, and mirrored past its edges.
    static let picture = SIMD2<Double>(102, 68)
    /// How far the air shows above its edge.
    static let air: Double = 9
    /// Where the sun is about to come up: the direction along the skyline (radians from its middle).
    static let sun: Double = 0.08
    static let sunWidth: Double = 0.3
    /// The show's light passes over it this far to either side.
    static let reach: Double = 58

    static func image() -> CGImage? {
        guard let url = Bundle.main.url(forResource: "earth", withExtension: "jpg", subdirectory: "AppleModels"),
              let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
        return CGImageSourceCreateImageAtIndex(source, 0, nil)
    }

    struct Built {
        let ground: SCNNode
        let sky: SCNNode
        var nodes: [SCNNode] { [ground, sky] }
        /// Fed the relief's show time and burst flashes each frame, as its other materials are.
        var materials: [SCNMaterial] { nodes.compactMap { $0.geometry?.firstMaterial } }
    }

    static func build(image: CGImage, haze: NSValue) -> Built? {
        guard let ground = geometry(lift: 0), let sky = geometry(lift: air) else { return nil }
        func material(_ fragment: String) -> SCNMaterial {
            let m = SCNMaterial()
            m.lightingModel = .constant
            m.diffuse.contents = RenderBridge.color(hex: 0xFFFFFF)
            m.locksAmbientWithDiffuse = false
            m.ambient.contents = RenderBridge.color(hex: 0x000000)
            m.shaderModifiers = [.geometry: light, .surface: fragment]
            let zero = NSValue(scnVector4: SCNVector4(0, 0, 0, 0))
            m.setValue(NSValue(scnVector4: SCNVector4(0, 0, -1, 0)), forKey: "showTime")
            m.setValue(haze, forKey: "cityHaze")
            m.setValue(zero, forKey: "burstA")
            m.setValue(zero, forKey: "burstB")
            return m
        }
        let land = material(groundSurface)
        let map = SCNMaterialProperty(contents: image)
        map.wrapS = .mirror
        map.wrapT = .mirror
        map.mipFilter = .linear
        map.maxAnisotropy = 8
        land.setValue(map, forKey: "earthPicture")
        let halo = material(airSurface)
        halo.cullMode = .front
        halo.blendMode = .add
        halo.writesToDepthBuffer = false
        func node(_ g: SCNGeometry, _ m: SCNMaterial, _ name: String, order: Int) -> SCNNode {
            g.materials = [m]
            let node = SCNNode(geometry: g)
            node.name = name
            node.castsShadow = false
            node.renderingOrder = order
            return node
        }
        return Built(ground: node(ground, land, "finale_earth", order: 0), sky: node(sky, halo, "finale_earth_air", order: 1))
    }

    /// The cap, with the picture laid on it from above.
    static func geometry(lift: Double, center: SIMD3<Double> = FinaleEarth.center) -> SCNGeometry? {
        let rings = 30
        let turns = 72
        let r = radius + lift
        var positions: [SCNVector3] = []
        var normals: [SCNVector3] = []
        var uvs: [CGPoint] = []
        var indices: [UInt32] = []
        for i in 0...rings {
            let down = capDeg * .pi / 180 * Double(i) / Double(rings)
            for k in 0...turns {
                let a = Double(k) / Double(turns) * .pi * 2
                let n = SIMD3<Double>(sin(down) * sin(a), cos(down), sin(down) * cos(a))
                let p = center + n * r
                normals.append(SCNVector3(Float(n.x), Float(n.y), Float(n.z)))
                positions.append(SCNVector3(Float(p.x), Float(p.y), Float(p.z)))
                uvs.append(CGPoint(x: 0.5 + n.x * r / picture.x, y: n.z * r / picture.y))
                if i == rings || k == turns { continue }
                let at = UInt32(i * (turns + 1) + k)
                let below = at + UInt32(turns + 1)
                indices += [at, below, at + 1, at + 1, below, below + 1]
            }
        }
        return SCNGeometry(
            sources: [SCNGeometrySource(vertices: positions), SCNGeometrySource(normals: normals), SCNGeometrySource(textureCoordinates: uvs)],
            elements: [SCNGeometryElement(indices: indices, primitiveType: .triangles)]
        )
    }

    /// Per corner: how far the show's light has come (the wave goes over the Earth from side to side with the city's,
    /// softly), the fireworks' wash and the haze from 14 s on.
    private static var light: String {
        """
        #pragma arguments
        float4 showTime;
        float4 cityHaze;
        float4 burstA;
        float4 burstB;

        #pragma varyings
        float3 earthWorld;
        float2 earthUV;
        float4 earthLit;
        float4 earthHaze;

        #pragma body
        float uT = showTime.x;
        float3 wp = (scn_node.modelTransform * float4(_geometry.position.xyz, 1.0)).xyz;
        float side = clamp((wp.x + \(reach)) / \(reach * 2), 0.0, 1.0);
        float pass = showTime.y > 0.5 ? \(CityFinale.riseEnd + 1) : \(CityFinale.riseEnd) + side * \(CityFinale.waveEnd - CityFinale.riseEnd);
        float s = clamp((uT - pass) / 1.8, 0.0, 1.0);
        s = s * s * (3.0 - 2.0 * s);
        float d = clamp(uT - 14.0, 0.0, 1.0);
        float h = clamp((uT - 14.0) / 1.4, 0.0, 1.0);
        float x = side * 64.0;
        float dA = (x - burstA.w) / 15.0;
        float dB = (x - burstB.w) / 15.0;
        out.earthWorld = wp;
        out.earthUV = _geometry.texcoords[0];
        out.earthLit = float4(burstA.rgb * exp(-dA * dA) + burstB.rgb * exp(-dB * dB), s * (1.0 - 0.35 * d * d * (3.0 - 2.0 * d)));
        out.earthHaze = float4(cityHaze.rgb, clamp(h * h * (3.0 - 2.0 * h) * 0.4 * cityHaze.w, 0.0, 0.58));
        """
    }

    /// The air's colour in a direction (`earthDir`, from the eye): blue, and warm where the sun is coming up.
    static var airColour: String {
        """
        float earthTurn = (atan2(-earthDir.x, -earthDir.z) - \(sun)) / \(sunWidth);
        float earthSun = exp(-earthTurn * earthTurn);
        float3 earthAir = mix(float3(0.07, 0.36, 1.0), float3(1.0, 0.55, 0.22), earthSun * 0.8) * (0.55 + 0.75 * earthSun);
        """
    }

    private static var groundSurface: String {
        """
        #pragma arguments
        texture2d<float> earthPicture;

        #pragma body
        constexpr sampler earthSampler(filter::linear, mip_filter::linear, address::mirrored_repeat, max_anisotropy(8));
        float3 earthEye = scn_frame.inverseViewTransform[3].xyz;
        float3 earthDir = normalize(in.earthWorld - earthEye);
        \(airColour)
        float earthOn = in.earthLit.w;
        float3 earthUp = normalize(in.earthWorld - float3(\(center.x), \(center.y), \(center.z)));
        float earthEdge = 1.0 - max(0.0, dot(earthUp, -earthDir));
        float3 earthTex = earthPicture.sample(earthSampler, in.earthUV).rgb;
        // the towns' lights come on as the wave of light passes over them
        float earthTowns = smoothstep(0.02, 0.22, earthTex.r - earthTex.b);
        float3 earthCol = earthTex * (0.45 + 0.6 * earthOn) + earthTex * earthTowns * 2.2 * earthOn;
        earthCol = mix(earthCol, earthAir * (0.35 + 0.45 * earthOn), pow(earthEdge, 5.0) * 0.85);
        earthCol += in.earthLit.rgb * 0.16 * (0.4 + earthTex);
        earthCol = mix(earthCol, in.earthHaze.rgb, in.earthHaze.a);
        _surface.diffuse = float4(earthCol, 1.0);
        _surface.emission = float4(0.0);
        _surface.specular = float4(0.0);
        """
    }

    /// The air above the edge: how near each line of sight comes to the ground.
    private static var airSurface: String {
        """
        #pragma body
        float3 earthEye = scn_frame.inverseViewTransform[3].xyz;
        float3 earthDir = normalize(in.earthWorld - earthEye);
        \(airColour)
        float3 earthTo = float3(\(center.x), \(center.y), \(center.z)) - earthEye;
        float earthHeight = (length(cross(earthDir, earthTo)) - \(radius)) / \(air);
        float earthGlow = exp(-max(0.0, earthHeight) * mix(7.0, 4.2, earthSun)) * (1.0 - smoothstep(0.6, 1.0, earthHeight));
        _surface.diffuse = float4(earthAir * earthGlow * (0.35 + 0.45 * in.earthLit.w), 1.0);
        _surface.emission = float4(0.0);
        _surface.specular = float4(0.0);
        """
    }
}
