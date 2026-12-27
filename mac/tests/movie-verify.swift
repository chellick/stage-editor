// Confirm a finished MP4 is playable and decodes through the macOS media stack.
// Run on a known fixture with VIDEO WIDTH HEIGHT FPS DURATION as arguments.
import AVFoundation
import Foundation

let args = CommandLine.arguments
let asset = AVURLAsset(url: URL(fileURLWithPath: args[1]))
guard asset.isPlayable,
      let video = asset.tracks(withMediaType: .video).first,
      let audio = asset.tracks(withMediaType: .audio).first else {
  fatalError("Expected playable audio and video tracks")
}
let images = AVAssetImageGenerator(asset: asset)
images.requestedTimeToleranceAfter = .zero
images.requestedTimeToleranceBefore = .zero
let frame = try images.copyCGImage(at: CMTime(value: 31, timescale: Int32(video.nominalFrameRate)), actualTime: nil)
if args.count == 6 {
  precondition(frame.width == Int(args[2]) && frame.height == Int(args[3]))
  precondition(video.nominalFrameRate == Float(args[4]))
  precondition(abs(CMTimeGetSeconds(asset.duration) - (Double(args[5]) ?? 0)) < 0.05)
}
let reader = try AVAssetReader(asset: asset)
let samples = AVAssetReaderTrackOutput(track: audio, outputSettings: [AVFormatIDKey: kAudioFormatLinearPCM])
reader.add(samples)
precondition(reader.startReading())
var count = 0
while let buffer = samples.copyNextSampleBuffer() { count += CMSampleBufferGetNumSamples(buffer) }
precondition(abs(Double(count) / 48_000 - CMTimeGetSeconds(asset.duration)) < 0.05 && reader.status == .completed)
print("AVFoundation decoded", frame.width, "×", frame.height, "video,", video.nominalFrameRate, "fps,", count, "audio samples.")
