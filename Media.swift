import AVFoundation
import UIKit
import VideoToolbox

// One decoder per remote connection. The reliable stream preserves reference order.
final class RemoteVideo {
  private var session: VTDecompressionSession?
  private var format: CMVideoFormatDescription?
  private var parameters = Data()
  private let invalid = URLError(.cannotDecodeContentData)
  deinit { if let session { VTDecompressionSessionInvalidate(session) } }

  private func configure(_ sps: Data, _ pps: Data) throws {
    var description: CMVideoFormatDescription?
    let status = sps.withUnsafeBytes { s in
      pps.withUnsafeBytes { p in
        CMVideoFormatDescriptionCreateFromH264ParameterSets(
          allocator: kCFAllocatorDefault, parameterSetCount: 2,
          parameterSetPointers: [
            s.bindMemory(to: UInt8.self).baseAddress!, p.bindMemory(to: UInt8.self).baseAddress!,
          ], parameterSetSizes: [s.count, p.count], nalUnitHeaderLength: 4,
          formatDescriptionOut: &description)
      }
    }
    guard status == noErr, let description else { throw invalid }
    let size = CMVideoFormatDescriptionGetDimensions(description)
    guard size.width > 0, size.height > 0, size.width <= 4096, size.height <= 4096 else {
      throw invalid
    }
    if let session { VTDecompressionSessionInvalidate(session) }
    session = nil
    let attrs = [kCVPixelBufferPixelFormatTypeKey: kCVPixelFormatType_32BGRA] as CFDictionary
    guard
      VTDecompressionSessionCreate(
        allocator: kCFAllocatorDefault, formatDescription: description, decoderSpecification: nil,
        imageBufferAttributes: attrs, outputCallback: nil, decompressionSessionOut: &session)
        == noErr
    else { throw invalid }
    format = description
  }

  func decode(_ data: Data) throws -> UIImage {
    var offset = 4
    func parameter() throws -> Data {
      guard offset + 2 <= data.count else { throw invalid }
      let n = Int(data[offset]) * 256 + Int(data[offset + 1])
      offset += 2
      guard n > 0, offset + n <= data.count else { throw invalid }
      defer { offset += n }
      return data.subdata(in: offset..<offset + n)
    }
    let sps = try parameter()
    let pps = try parameter()
    let header = data.prefix(offset)
    if parameters != header {
      try configure(sps, pps)
      parameters = Data(header)
    }
    guard let session, let format else { throw invalid }
    let len = data.count - offset
    var block: CMBlockBuffer?
    guard len > 4,
      CMBlockBufferCreateWithMemoryBlock(
        allocator: kCFAllocatorDefault, memoryBlock: nil, blockLength: len,
        blockAllocator: kCFAllocatorDefault, customBlockSource: nil, offsetToData: 0,
        dataLength: len, flags: 0, blockBufferOut: &block) == noErr, let block
    else { throw invalid }
    let copy = data.withUnsafeBytes {
      CMBlockBufferReplaceDataBytes(
        with: $0.baseAddress!.advanced(by: offset), blockBuffer: block, offsetIntoDestination: 0,
        dataLength: len)
    }
    var sample: CMSampleBuffer?
    guard copy == noErr,
      CMSampleBufferCreateReady(
        allocator: kCFAllocatorDefault, dataBuffer: block, formatDescription: format,
        sampleCount: 1, sampleTimingEntryCount: 0, sampleTimingArray: nil, sampleSizeEntryCount: 1,
        sampleSizeArray: [len], sampleBufferOut: &sample) == noErr, let sample
    else { throw invalid }
    // No asynchronous or temporal processing flags. Output arrives before return.
    final class Result: @unchecked Sendable { var image: CGImage? }
    let result = Result()
    let status = VTDecompressionSessionDecodeFrame(
      session, sampleBuffer: sample, flags: [], infoFlagsOut: nil
    ) { status, _, pixel, _, _ in
      if status == noErr, let pixel {
        VTCreateCGImageFromCVPixelBuffer(pixel, options: nil, imageOut: &result.image)
      }
    }
    guard status == noErr, let image = result.image else { throw invalid }
    return UIImage(cgImage: image)
  }
}

// The input tap may return a variable number of samples. Never pad between taps.
final class SpeechEncoder {
  private let converter: AVAudioConverter
  private let input: AVAudioPCMBuffer
  private let format: AVAudioFormat
  init(_ pcm: AVAudioFormat) throws {
    var asbd = AudioStreamBasicDescription(
      mSampleRate: 24000, mFormatID: kAudioFormatOpus, mFormatFlags: 0, mBytesPerPacket: 0,
      mFramesPerPacket: 480, mBytesPerFrame: 0, mChannelsPerFrame: 1, mBitsPerChannel: 0,
      mReserved: 0)
    guard let f = AVAudioFormat(streamDescription: &asbd),
      let enc = AVAudioConverter(from: pcm, to: f),
      let buf = AVAudioPCMBuffer(pcmFormat: pcm, frameCapacity: 480)
    else { throw URLError(.cannotCreateFile) }
    format = f
    converter = enc
    converter.bitRate = 32000
    converter.primeMethod = .none
    input = buf
    input.frameLength = 0
  }
  func append(_ p: UnsafePointer<Int16>, _ count: Int, emit: (Data) -> Void) throws {
    var offset = 0
    while offset < count {
      let filled = Int(input.frameLength)
      let n = min(count - offset, 480 - filled)
      input.int16ChannelData![0].advanced(by: filled).update(from: p.advanced(by: offset), count: n)
      offset += n
      input.frameLength = AVAudioFrameCount(filled + n)
      if input.frameLength < 480 { continue }
      let packet = AVAudioCompressedBuffer(
        format: format, packetCapacity: 1, maximumPacketSize: 1500)
      var supplied = false
      let status = converter.convert(to: packet, error: nil) { [input] _, st in
        if supplied {
          st.pointee = .noDataNow
          return nil
        }
        supplied = true
        st.pointee = .haveData
        return input
      }
      input.frameLength = 0
      guard status != .error, packet.packetCount == 1, packet.byteLength > 0,
        packet.byteLength <= 1275
      else { throw URLError(.cannotCreateFile) }
      emit(Data(bytes: packet.data, count: Int(packet.byteLength)))
    }
  }
}
