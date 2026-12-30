import XCTest
@testable import MouthLifeCore

/// A Spot Quiz line carries a tooth's name inside a longer sentence. The name is a pattern
/// ("Upper Right {0}"), so it must be translated before the sentence is built, as the web does with
/// `nameOf` (src/config/dentalChart.ts); translating only the finished line left it English.
final class DentalChartQuizL10nTests: XCTestCase {
    override func tearDown() {
        L10n.setLanguage("en")
        super.tearDown()
    }

    /// `rand` values that pick tooth #3 (Upper Right 1st Molar), then the given prompt style.
    private func upperRightFirstMolar(style: Int) -> () -> Double {
        var values = [2.5 / 32.0, (Double(style) + 0.5) / 4.0]
        return { values.removeFirst() }
    }

    func testQuizPromptNamesTheToothInSpanish() {
        L10n.setLanguage("es")
        defer { L10n.setLanguage("en") }

        let byName = DentalChart.buildSpotQuizQuestion(rand: upperRightFirstMolar(style: 1), localize: L10n.t)
        XCTAssertEqual(byName.targetUniversal, 3)
        XCTAssertEqual(byName.difficulty, .name)
        XCTAssertEqual(L10n.t(byName.prompt), "¡Encuentra el 1.er molar superior derecho!")

        let full = DentalChart.buildSpotQuizQuestion(rand: upperRightFirstMolar(style: 0), localize: L10n.t)
        XCTAssertEqual(full.difficulty, .full)
        XCTAssertEqual(
            L10n.t(full.prompt),
            "¿Puedes tocar el 1.er molar superior derecho (Molar de los seis años) - #3 / FDI 16?"
        )

        let right = DentalChart.gradeSpotAnswer(targetUniversal: 3, tappedUniversal: 3, localize: L10n.t)
        XCTAssertFalse(L10n.t(right.message).contains("Upper Right"), L10n.t(right.message))
        let miss = DentalChart.gradeSpotAnswer(targetUniversal: 3, tappedUniversal: 14, localize: L10n.t)
        XCTAssertFalse(L10n.t(miss.message).contains("Upper Left"), L10n.t(miss.message))
    }

    func testQuizPromptStaysEnglishByDefault() {
        let q = DentalChart.buildSpotQuizQuestion(rand: upperRightFirstMolar(style: 1))
        XCTAssertEqual(q.prompt, "Find the Upper Right 1st Molar!")
    }
    func testAQuestionIsAnsweredOnce() {
        XCTAssertTrue(DentalChart.takesSpotAnswer(after: nil))
        let miss = DentalChart.gradeSpotAnswer(targetUniversal: 3, tappedUniversal: 14, currentStreak: 4)
        XCTAssertTrue(DentalChart.takesSpotAnswer(after: miss), "a miss may be tried again")
        let right = DentalChart.gradeSpotAnswer(targetUniversal: 3, tappedUniversal: 3, currentStreak: 4)
        XCTAssertFalse(DentalChart.takesSpotAnswer(after: right), "the right tooth again must not add to the streak")
    }
}
