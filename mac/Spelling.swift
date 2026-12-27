// Stage spelling checks are explicit and use only NSSpellChecker. Stage never
// learns a word on behalf of the operating system. The app keeps its own list.
import AppKit
import Foundation

struct Batch: Decodable {
    let words: [String]
    let language: String
}
struct Finding: Encodable {
    let index: Int
    let guesses: [String]
}
struct Result: Encodable {
    let issues: [Finding]
    let languages: [String]
    let truncated: Bool
}
func run() throws -> Result {
    let bytes = FileHandle.standardInput.readDataToEndOfFile()
    guard bytes.count <= 4 * 1024 * 1024 else { exit(2) }
    let input = try JSONDecoder().decode(Batch.self, from: bytes)
    guard input.words.count <= 20000 else { exit(2) }
    let checker = NSSpellChecker.shared
    let tag = NSSpellChecker.uniqueSpellDocumentTag()
    defer { checker.closeSpellDocument(withTag: tag) }
    let requested = ["ru", "en_US", "en_GB", "en_CA", "de", "fr", "it", "es", "pt", "uk", "pl"]
    let available = checker.availableLanguages
    var names: [String: String] = [:]
    for code in requested {
        if available.contains(code) { names[code] = code }
        else if code == "en_US", available.contains("en") { names[code] = "en" }
        else if !code.contains("_") { names[code] = available.first { $0.hasPrefix(code + "_") } }
    }
    var issues = [Finding]()
    var truncated = false
    for (index, word) in input.words.enumerated() {
        guard word.utf16.count <= 128, word.utf16.count >= 2 else { continue }
        let cyrillic = word.unicodeScalars.contains { $0.value >= 0x400 && $0.value <= 0x52F }
        let language = input.language == "auto" ? (cyrillic ? "ru" : "en_US") : input.language
        guard let code = names[language] else { continue }
        if language != "auto" && (language == "ru" || language == "uk") != cyrillic { continue }
        let range = checker.checkSpelling(of: word, startingAt: 0, language: code, wrap: false,
                                          inSpellDocumentWithTag: tag, wordCount: nil)
        if range.location == NSNotFound || range.length == 0 { continue }
        if range.location != 0 || range.length != word.utf16.count { continue }
        if issues.count == 500 { truncated = true; break }
        let guesses = checker.guesses(forWordRange: range, in: word, language: code, inSpellDocumentWithTag: tag) ?? []
        issues.append(Finding(index: index, guesses: Array(guesses.filter { $0.utf16.count <= 128 }.prefix(7))))
    }
    return Result(issues: issues, languages: names.keys.sorted(), truncated: truncated)
}
do {
    let result = try run()
    FileHandle.standardOutput.write(try JSONEncoder().encode(result))
} catch {
    exit(1)
}
