/// The extra cities share campaign harmonies and medal slots, but each has its own recordings.
public enum CityRecordings {
    private static let bonusDives = Dictionary(uniqueKeysWithValues: WorldRegistry.bonusWorlds.map {
        ($0.id, [$0.hostId, $0.id])
    })

    /// Only an arcade dive overrides the theme's recording. Radio and brushing keep their stations.
    public static func preferredDiveStems(mode: AppMode, worldId: String) -> [String] {
        guard mode == .arcade else { return [] }
        return bonusDives[worldId] ?? []
    }

    static let bonusFinales = WorldRegistry.bonusWorlds.map {
        ["finale_\($0.hostId)", "finale_\($0.id)"]
    }

    /// Route order matches the web and Quest. An unknown host keeps its synthesized score.
    public static func finaleIndex(slot: Int, bonusHostId: String?) -> Int? {
        guard let bonusHostId else { return slot }
        guard let index = WorldRegistry.bonusWorlds.firstIndex(where: { $0.hostId == bonusHostId }) else { return nil }
        return CityFinale.campaignPieces + index
    }
}
