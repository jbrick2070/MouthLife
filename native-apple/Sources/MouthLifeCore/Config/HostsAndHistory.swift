import Foundation

public struct SkinToneSwatch: Codable, Equatable, Sendable, Identifiable {
    public var id: Int { index }
    public var index: Int
    public var label: String
    public var hex: String

    public init(index: Int, label: String, hex: String) {
        self.index = index
        self.label = label
        self.hex = hex
    }
}

public enum HostsAndHistory {
    /// Inclusive Fitzpatrick I–VI realistic human skin tone palette with warm/cool/neutral undertones.
    public static let skinToneSwatches: [SkinToneSwatch] = [
        SkinToneSwatch(index: 0, label: "Porcelain Ivory", hex: "#F6DDD0"),
        SkinToneSwatch(index: 1, label: "Warm Alabaster", hex: "#ECC3A8"),
        SkinToneSwatch(index: 2, label: "Golden Sand", hex: "#DFA982"),
        SkinToneSwatch(index: 3, label: "Olive Honey", hex: "#C98E63"),
        SkinToneSwatch(index: 4, label: "Warm Sienna", hex: "#A96B44"),
        SkinToneSwatch(index: 5, label: "Rich Amber Umber", hex: "#844D2E"),
        SkinToneSwatch(index: 6, label: "Deep Espresso", hex: "#5D331E"),
        SkinToneSwatch(index: 7, label: "Obsidian Mahogany", hex: "#3B1F14")
    ]

    public static let realisticSkinTones: [String] = skinToneSwatches.map(\.hex)

    public static let historicalFieldNotes: [HistoricalFieldNote] = [
        HistoricalFieldNote(
            id: "cosmic_hydroxyapatite",
            yearLabel: "Billions of Yrs Ago → Today",
            locationLabel: "Exploding Stars & Enamel-Building Cells",
            title: "Stardust Harder Than Iron: Tooth Enamel",
            scientistOrCulture: "Star Science & Enamel Crystals",
            summary: "The calcium in your teeth was made inside dying stars long ago. Special cells packed it into tiny crystal rods. Enamel is harder than iron, but quartz and diamond can still scratch it.",
            enamelLesson: "Being hard does not stop acid. Germ acid pulls minerals out of enamel. Fluoride locks in and makes enamel much harder for acid to melt."
        ),
        HistoricalFieldNote(
            id: "1498_beijing_1683_delft",
            yearLabel: "1498 Beijing & 1683 Delft",
            locationLabel: "Ming Dynasty China & Delft, Netherlands",
            title: "The First Bristle Brush & the First Germs Ever Seen",
            scientistOrCulture: "Ming Innovators & Antonie van Leeuwenhoek",
            summary: "In 1498 in China, people set stiff hog hairs into a bone handle. It was the first bristle toothbrush. In 1683 in Delft, Antonie van Leeuwenhoek looked at plaque from his own teeth with a microscope he made. He saw millions of tiny swimming germs. Vinegar could not kill the germs hiding deep in thick plaque!",
            enamelLesson: "Leeuwenhoek found a rule that is still true: a rinse alone can’t get through thick plaque. You have to brush it off first."
        ),
        HistoricalFieldNote(
            id: "1819_1948_new_orleans",
            yearLabel: "1819 & 1948 New Orleans",
            locationLabel: "New Orleans, Louisiana, USA",
            title: "Silk Floss & the 45° Gumline Brush",
            scientistOrCulture: "Levi Spear Parmly & Dr. Charles C. Bass",
            summary: "In 1819 in New Orleans, dentist Levi Spear Parmly told people to use waxed silk floss to clean between teeth, where no brush fits. More than 100 years later in the same city, Dr. Charles Bass studied the tiny gap where gums meet teeth. He taught the gentle 45° soft-brush method used all over the world today.",
            enamelLesson: "Hard scrubbing hurts gums and still misses the gaps between teeth. Gentle tilted brushing plus C-shape flossing protects both teeth and gums."
        ),
        HistoricalFieldNote(
            id: "1940_chicago_stephan",
            yearLabel: "1940 Chicago",
            locationLabel: "University of Illinois, Chicago & Global Cities",
            title: "Timing the Hidden Acid Clock",
            scientistOrCulture: "Dr. Robert M. Stephan",
            summary: "In 1940 in Chicago, Dr. Robert Stephan put tiny sensors right on people’s plaque. Within 3 minutes of a sugar rinse, the plaque turned acid enough to harm enamel. It took 20 to 40 minutes for spit to wash the acid away.",
            enamelLesson: "Five small sugary sips across an afternoon keep acid on your teeth far longer than one dessert with dinner."
        ),
        HistoricalFieldNote(
            id: "1901_colorado_accra_miswak",
            yearLabel: "Chewing Sticks & the Fluoride Mystery (1901–1945)",
            locationLabel: "Accra / West Africa & Colorado Springs → Grand Rapids",
            title: "Plant Minerals & the Fluoride Detective Story",
            scientistOrCulture: "Miswak Chewing-Stick Tradition & Drs. McKay, Churchill & Dean",
            summary: "For thousands of years, people in Africa, the Middle East and South Asia have cleaned their teeth with chewing sticks called miswak. Chewing makes more spit, which protects teeth. From 1901 to 1945, three scientists solved the “Colorado Stain” mystery. Too much fluoride in drinking water stained teeth. But a tiny amount meant far fewer cavities. Later, scientists learned why: fluoride helps enamel rebuild stronger.",
            enamelLesson: "Spit washes acid away. Fluoride slips into the enamel crystals and helps them stand up to the next acid attack."
        ),
        HistoricalFieldNote(
            id: "1973_skylab_orbit",
            yearLabel: "1973 Skylab & 1978 Germ-Slime Science",
            locationLabel: "Houston Johnson Space Center & Low-Earth Orbit (Skylab, ~435 km)",
            title: "Teeth in Space & Germ Slime Forts",
            scientistOrCulture: "NASA Skylab Mouth Germ Team & J.W. Costerton",
            summary: "On NASA’s 1973 Skylab flights, scientists saw that cavity germs grew faster in space, where astronauts had no sink to spit in. In 1978, J.W. Costerton named these sticky germ cities “biofilms”. The germs work together inside a slimy shield.",
            enamelLesson: "Old plaque works like a team shield. Cleaning your teeth every day, on Earth or in space, stops a thin film of germs from growing into a fort."
        ),
        // https://www.amnh.org/research/science-conservation/projects/case-studies/echinoderms
        HistoricalFieldNote(
            id: "2019_urchin_teeth",
            yearLabel: "2019 • Sea Urchin Teeth",
            locationLabel: "The reef floor",
            title: "Five Teeth That Sharpen Themselves",
            scientistOrCulture: "Northwestern University and UC San Diego",
            summary: "How does a sea urchin scrape rocks without wearing its teeth flat? It has five teeth. Tiny chips break away along weak spots, leaving a fresh cutting edge. In 2019, researchers watched this happen under a microscope.",
            enamelLesson: "A sea urchin sharpens its five teeth by losing tiny chips. In the reef, protect your enamel by looping past the springs."
        ),
        // https://pubmed.ncbi.nlm.nih.gov/31558712/
        HistoricalFieldNote(
            id: "2019_enamel_prisms",
            yearLabel: "2019 • Inside Enamel",
            locationLabel: "A human tooth under the microscope",
            title: "The Crack That Turned a Corner",
            scientistOrCulture: "The hidden structure of human enamel",
            summary: "A straight crack has an easy path. Inside a rod of enamel, tiny crystals tilt in slightly different directions. In 2019, scientists mapped those angles. Their computer model showed a crack changing course at each tilt.",
            enamelLesson: "Tiny turns between crystals help steer cracks off course. The turns between the vault rooms follow the same idea."
        ),
        // https://www.dental.umaryland.edu/about/
        HistoricalFieldNote(
            id: "1840_baltimore_college",
            yearLabel: "1840 Baltimore",
            locationLabel: "Baltimore, Maryland, USA",
            title: "The World’s First Dental College",
            scientistOrCulture: "Horace Hayden and Chapin Harris",
            summary: "In 1840, Maryland chartered the Baltimore College of Dental Surgery. It was the world’s first dental college. Today its story continues at the University of Maryland School of Dentistry.",
            enamelLesson: "The world’s first dental college opened in Baltimore in 1840. Its legacy lives on at the University of Maryland School of Dentistry."
        )
    ]

    public static let hostCities: [HostCityDef] = [
        HostCityDef(
            id: "toronto",
            worldId: "world_1",
            city: "Toronto",
            country: "Canada",
            lat: 43.65,
            lon: -79.38,
            isOrbital: false,
            hostName: "Maya Lin-Okafor",
            hostRole: "City Architect",
            hostSkinToneHex: "#844D2E",
            hostAccentHex: "#38bdf8",
            unlockStampsRequired: 0,
            playableInSlice: true,
            scenarioSummary: "At night your mouth makes less spit. So a thin film, sticky bits between teeth and germs in the molar grooves settle in before Maya’s morning trip to work.",
            historyNoteId: "1498_beijing_1683_delft",
            signatureTreat: RegionalTreatDef(
                id: "treat_toronto_espresso",
                name: "Maple Oat Cortado & Croissant",
                city: "Toronto",
                emoji: "☕",
                phDropNote: "Sticky pastry bits get stuck in molar grooves, and maple sugar feeds cavity germs."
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
            hostRole: "Brass Instrument Makers",
            hostSkinToneHex: "#5D331E",
            hostAccentHex: "#fb7185",
            unlockStampsRequired: 4,
            playableInSlice: true,
            scenarioSummary: "Late band practice and fast, hard brushing leave the gumline sore and miss the tight gaps between teeth.",
            historyNoteId: "1819_1948_new_orleans",
            signatureTreat: RegionalTreatDef(
                id: "treat_nola_beignet",
                name: "Powdered Café Beignet",
                city: "New Orleans",
                emoji: "🍩",
                phDropNote: "Fine powdered sugar melts fast into the gumline and the gaps between teeth."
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
            hostRole: "Sound Engineer",
            hostSkinToneHex: "#DFA982",
            hostAccentHex: "#c084fc",
            unlockStampsRequired: 8,
            playableInSlice: true,
            scenarioSummary: "Sipping sweet soda every 20 minutes during late-night music mixing starts the acid clock again and again.",
            historyNoteId: "1940_chicago_stephan",
            signatureTreat: RegionalTreatDef(
                id: "treat_tokyo_melon",
                name: "Craft Yuzu-Melon Fizz",
                city: "Tokyo",
                emoji: "🍈",
                phDropNote: "Sweet fizzy sips, one after another, keep acid on the teeth for 20 minutes each time."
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
            hostRole: "Marathon Scientist",
            hostSkinToneHex: "#3B1F14",
            hostAccentHex: "#fbbf24",
            unlockStampsRequired: 14,
            playableInSlice: true,
            scenarioSummary: "Tart hibiscus drinks on long, hot runs make teeth acid. Being thirsty means less spit to wash the acid away.",
            historyNoteId: "1901_colorado_accra_miswak",
            signatureTreat: RegionalTreatDef(
                id: "treat_accra_sobolo",
                name: "Chilled Spiced Hibiscus Sobolo",
                city: "Accra",
                emoji: "🌺",
                phDropNote: "Tangy hibiscus acid softens the outer enamel for a while, until spit washes it away."
            )
        ),
        HostCityDef(
            id: "orbit_aurora",
            worldId: "world_5",
            city: "Station Aurora (408 km LEO)",
            country: "Low-Earth Orbit / Houston Link",
            lat: 29.55,
            lon: -95.09,
            isOrbital: true,
            hostName: "Specialist Tariq Al-Mansoor",
            hostRole: "Space Station Scientist",
            hostSkinToneHex: "#C98E63",
            hostAccentHex: "#34d399",
            unlockStampsRequired: 20,
            playableInSlice: true,
            scenarioSummary: "In space there is no sink to spit in. A sticky germ slime dome is trying to take over the molars.",
            historyNoteId: "1973_skylab_orbit",
            signatureTreat: RegionalTreatDef(
                id: "treat_orbit_berry",
                name: "Zero-G Freeze-Dried Berry Bar",
                city: "Station Aurora",
                emoji: "🚀",
                phDropNote: "Dried fruit sugar sticks hard to the chewing tops of teeth in space."
            )
        )
    ]

    /// The five campaign hosts keep their places. Three teams also lead optional dives.
    public static let bonusCities: [HostCityDef] = [
        expedition(3, "geyser_reef", "2019_urchin_teeth", "world_6", "Geyser Reef", "Iceland", 64.15, -21.94, "#39e5cb",
                   "Five teeth, always sharp. What grazes on the reef below the springs?"),
        expedition(4, "prism_vault", "2019_enamel_prisms", "world_8", "Prism Vault", "Orbit", -23.0, -67.75, "#bd9aff",
                   "Why does the vault keep turning? The answer is hidden inside a tooth."),
        expedition(1, "lantern_canals", "1840_baltimore_college", "world_7", "Baltimore", "Maryland, USA", 39.29, -76.62, "#ffb257",
                   "Follow the lanterns to College Wharf. What opened in Baltimore in 1840?")
    ]

    private static func expedition(_ team: Int, _ id: String, _ note: String, _ world: String, _ city: String,
                                   _ country: String, _ lat: Double, _ lon: Double, _ accent: String,
                                   _ brief: String) -> HostCityDef {
        var stop = hostCities[team]
        stop.id = id
        stop.worldId = world
        stop.city = city
        stop.country = country
        stop.lat = lat
        stop.lon = lon
        stop.hostAccentHex = accent
        stop.unlockStampsRequired = 0
        stop.scenarioSummary = brief
        stop.historyNoteId = note
        return stop
    }

    public static let allCities = hostCities + bonusCities

    public static let hostCityIds: Set<String> = Set(hostCities.map(\.id))
    public static let historyNoteIds: Set<String> = Set(historicalFieldNotes.map(\.id))

    public static func host(byId id: String) -> HostCityDef? {
        allCities.first { $0.id == id }
    }

    public static func hostOrDefault(byId id: String) -> HostCityDef {
        host(byId: id) ?? hostCities[0]
    }

    public static func host(forWorldId worldId: String) -> HostCityDef? {
        allCities.first { $0.worldId == worldId }
    }

    public static func note(byId id: String) -> HistoricalFieldNote? {
        historicalFieldNotes.first { $0.id == id }
    }
}
