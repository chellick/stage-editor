// Stage image tools. Arguments are mode and preferred language. Input is a
// single encoded image via stdin. No resource path or external endpoint.
import Foundation
import CoreGraphics
import CoreImage
import ImageIO
import Vision
import UniformTypeIdentifiers

enum ImageIssue: String, Error {
    case mode, file, decode, empty, encode
}

struct Line: Codable {
    let text: String
    let confidence: Float
    let x, y, width, height: Double
}

func read(_ input: Data, limit: Int) throws -> CGImage {
    guard !input.isEmpty, input.count <= 64 * 1024 * 1024,
          let source = CGImageSourceCreateWithData(input as CFData, nil) else {
        throw ImageIssue.file
    }
    let opts = [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceThumbnailMaxPixelSize: limit,
        kCGImageSourceShouldCacheImmediately: true
    ] as CFDictionary
    guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, opts),
          image.width > 0, image.height > 0 else {
        throw ImageIssue.decode
    }
    return image
}

func textLines(_ image: CGImage, _ language: String) throws -> Data {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    let supported = Set(try request.supportedRecognitionLanguages())
    let preferred = language == "ru" ? ["ru-RU", "en-US"] : ["en-US", "ru-RU"]
    let requested = preferred.filter { supported.contains($0) }
    if !requested.isEmpty { request.recognitionLanguages = requested }
    request.automaticallyDetectsLanguage = true
    request.usesLanguageCorrection = true
    request.minimumTextHeight = 0.008
    let handler = VNImageRequestHandler(cgImage: image, options: [:])
    try handler.perform([request])
    var lines: [Line] = []
    for observation in (request.results ?? []).prefix(1000) {
        guard let candidate = observation.topCandidates(1).first,
              candidate.confidence >= 0.15 else { continue }
        let text = candidate.string.trimmingCharacters(in: .whitespacesAndNewlines)
        let rect = observation.boundingBox
        if !text.isEmpty && rect.width > 0 && rect.height > 0 {
            lines.append(Line(text: String(text.prefix(2048)), confidence: candidate.confidence,
                x: rect.minX, y: 1 - rect.maxY, width: rect.width, height: rect.height))
        }
    }
    if lines.isEmpty { throw ImageIssue.empty }
    return try JSONEncoder().encode(lines)
}

func cutout(_ image: CGImage) throws -> Data {
    let handler = VNImageRequestHandler(cgImage: image, options: [:])
    let request = VNGenerateForegroundInstanceMaskRequest()
    try handler.perform([request])
    guard let result = request.results?.first, !result.allInstances.isEmpty else {
        throw ImageIssue.empty
    }
    let mask = try result.generateScaledMaskForImage(forInstances: result.allInstances, from: handler)
    let subject = CIImage(cgImage: image)
    let transparent = CIImage(color: CIColor.clear).cropped(to: subject.extent)
    let output = subject.applyingFilter("CIBlendWithMask", parameters: [
        kCIInputMaskImageKey: CIImage(cvPixelBuffer: mask),
        kCIInputBackgroundImageKey: transparent
    ])
    guard let profile = CGColorSpace(name: CGColorSpace.sRGB),
          let png = CIContext(options: [.cacheIntermediates: false])
            .pngRepresentation(of: output, format: .RGBA8, colorSpace: profile) else {
        throw ImageIssue.encode
    }
    return png
}

do {
    let args = CommandLine.arguments
    guard args.count == 3, args[1] == "text" || args[1] == "cutout" else { throw ImageIssue.mode }
    let input = FileHandle.standardInput.readDataToEndOfFile()
    let image = try read(input, limit: args[1] == "text" ? 4096 : 6144)
    let output = args[1] == "text" ? try textLines(image, args[2]) : try cutout(image)
    try FileHandle.standardOutput.write(contentsOf: output)
} catch let issue as ImageIssue {
    FileHandle.standardError.write(Data(issue.rawValue.utf8))
    exit(issue == .empty ? 2 : 1)
} catch {
    let info = error as NSError
    FileHandle.standardError.write(Data("\(info.domain) \(info.code)".utf8))
    exit(3)
}
