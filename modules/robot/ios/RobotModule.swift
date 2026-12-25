import AVFoundation
import ExpoModulesCore
import UIKit

public final class RobotModule: Module {
  public func definition() -> ModuleDefinition {
    Name("RobotCamera")
    View(RobotView.self) {
      Events("onFrame", "onIssue")
      Prop("regions") { (view: RobotView, key: String) in view.pipeline.select(key) }
      Prop("record") { (view: RobotView, id: String) in view.pipeline.record(id) }
    }
  }
}

final class RobotView: ExpoView {
  let pipeline = CameraPipeline()
  let onFrame = EventDispatcher()
  let onIssue = EventDispatcher()
  private let preview = AVCaptureVideoPreviewLayer()
  private var previousIdleSetting: Bool?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    preview.session = pipeline.session
    preview.videoGravity = .resizeAspectFill
    layer.addSublayer(preview)
    pipeline.frame = { [weak self] key, tracks in
      DispatchQueue.main.async { self?.onFrame(["key": key, "tracks": tracks]) }
    }
    pipeline.issue = { [weak self] text in
      DispatchQueue.main.async { self?.onIssue(["message": text]) }
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    preview.frame = bounds
    if bounds.height > 0 { pipeline.resize(Double(bounds.width / bounds.height)) }
    preview.connection?.videoOrientation = .portrait
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil {
      if previousIdleSetting == nil { previousIdleSetting = UIApplication.shared.isIdleTimerDisabled }
      UIApplication.shared.isIdleTimerDisabled = true
      pipeline.start()
    } else {
      if let saved = previousIdleSetting { UIApplication.shared.isIdleTimerDisabled = saved }
      previousIdleSetting = nil
      pipeline.stop()
    }
  }
}

// All capture, motion and recording state stays on this serial queue.
final class CameraPipeline: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
  let session = AVCaptureSession()
  var frame: ((String, [[Double]]) -> Void)?
  var issue: ((String) -> Void)?
  private let queue = DispatchQueue(label: "tr.cdtp.denge.capture", qos: .userInitiated)
  private let flow = DengeCreate()
  private var aspect = 0.0
  private var key = ""
  private var boxes = [Double](repeating: 0, count: 8)
  private var reset = false
  private var last = -1.0
  private var requested = ""
  private var writer: AVAssetWriter?
  private var input: AVAssetWriterInput?

  deinit { DengeDestroy(flow) }

  func resize(_ ratio: Double) {
    queue.async { self.aspect = ratio }
  }

  func select(_ value: String) {
    queue.async {
      guard self.key != value,
            let array = try? JSONDecoder().decode([[Double]?].self, from: Data(value.utf8)) else { return }
      self.key = value
      self.boxes = [Double](repeating: 0, count: 8)
      for (i, entry) in array.prefix(2).enumerated() {
        if let box = entry, box.count == 4, box.allSatisfy({ (0...1).contains($0) }) {
          self.boxes.replaceSubrange(i*4..<(i*4+4), with: box)
        }
      }
      self.reset = true
    }
  }

  func start() {
    queue.async {
      guard !self.session.isRunning else { return }
      if self.session.inputs.isEmpty {
        guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back),
              let source = try? AVCaptureDeviceInput(device: device), self.session.canAddInput(source)
        else { self.issue?("Arka kamera kullanılamıyor"); return }
        let output = AVCaptureVideoDataOutput()
        output.alwaysDiscardsLateVideoFrames = true
        output.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String:
          kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange]
        self.session.beginConfiguration()
        if self.session.canSetSessionPreset(.hd1280x720) { self.session.sessionPreset = .hd1280x720 }
        self.session.addInput(source)
        guard self.session.canAddOutput(output) else {
          self.session.removeInput(source)
          self.session.commitConfiguration()
          self.issue?("Görüntü alınamadı")
          return
        }
        self.session.addOutput(output)
        output.connection(with: .video)?.videoOrientation = .portrait
        output.setSampleBufferDelegate(self, queue: self.queue)
        self.session.commitConfiguration()
      }
      self.session.startRunning()
    }
  }

  func stop() {
    queue.async {
      self.finishRecording()
      self.session.stopRunning()
    }
  }

  func record(_ id: String) {
    queue.async {
      if id == self.requested { return }
      self.finishRecording()
      if UInt64(id) != nil { self.requested = id }
    }
  }

  private func finishRecording() {
    requested = ""
    if let file = writer, file.status == .writing {
      input?.markAsFinished()
      let notify = issue
      file.finishWriting {
        if file.status != .completed { notify?("Video kaydedilemedi") }
      }
    }
    writer = nil
    input = nil
  }

  private func append(_ sample: CMSampleBuffer, _ buffer: CVPixelBuffer, _ time: CMTime) {
    guard !requested.isEmpty else { return }
    if writer == nil {
      let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        .appendingPathComponent(requested + ".mp4")
      let settings: [String: Any] = [AVVideoCodecKey: AVVideoCodecType.h264,
        AVVideoWidthKey: CVPixelBufferGetWidth(buffer), AVVideoHeightKey: CVPixelBufferGetHeight(buffer)]
      let track = AVAssetWriterInput(mediaType: .video, outputSettings: settings)
      track.expectsMediaDataInRealTime = true
      guard let file = try? AVAssetWriter(outputURL: url, fileType: .mp4), file.canAdd(track)
      else { requested = ""; issue?("Video oluşturulamadı"); return }
      file.add(track)
      guard file.startWriting() else { requested = ""; issue?("Kayıt başlatılamadı"); return }
      file.startSession(atSourceTime: time)
      writer = file
      input = track
    }
    if let track = input, track.isReadyForMoreMediaData && !track.append(sample) {
      finishRecording()
      issue?("Video kaydı kesildi")
    }
  }

  func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer,
                     from connection: AVCaptureConnection) {
    guard let image = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
    let time = CMSampleBufferGetPresentationTimeStamp(sampleBuffer)
    append(sampleBuffer, image, time)
    guard aspect > 0, boxes[2] > 0 || boxes[6] > 0, time.seconds - last >= 0.049 else { return }
    last = time.seconds
    guard CVPixelBufferLockBaseAddress(image, .readOnly) == kCVReturnSuccess else { return }
    defer { CVPixelBufferUnlockBaseAddress(image, .readOnly) }
    guard CVPixelBufferGetPlaneCount(image) > 0,
          let pixels = CVPixelBufferGetBaseAddressOfPlane(image, 0) else { return }
    var data = [Double](repeating: 0, count: 18)
    DengeFrame(flow, pixels.assumingMemoryBound(to: UInt8.self),
      Int32(CVPixelBufferGetWidthOfPlane(image, 0)), Int32(CVPixelBufferGetHeightOfPlane(image, 0)),
      Int32(CVPixelBufferGetBytesPerRowOfPlane(image, 0)), aspect, boxes, reset ? 1 : 0, &data)
    reset = false
    let tracks: [[Double]] = [0, 9].map { i in
      data[i + 5] > 0 ? Array(data[i..<(i + 9)]) : []
    }
    frame?(key, tracks)
  }
}
