import AVFoundation
import ExpoModulesCore
import UIKit

public final class RobotModule: Module {
  public func definition() -> ModuleDefinition {
    Name("RobotCamera")
    View(RobotView.self) {
      Events("onFrame", "onIssue")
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
    pipeline.frame = { [weak self] markers, focal, time in
      DispatchQueue.main.async { self?.onFrame(["markers": markers, "focal": focal, "time": time]) }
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

// All capture, detection and recording state stays on this serial queue.
final class CameraPipeline: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
  let session = AVCaptureSession()
  /// Markers as [id, x0, y0 ... x3, y3] in preview fractions, focal length in
  /// preview widths and the capture time in milliseconds.
  var frame: (([[Double]], Double, Double) -> Void)?
  var issue: ((String) -> Void)?
  private let queue = DispatchQueue(label: "tr.cdtp.denge.capture", qos: .userInitiated)
  private var aspect = 0.0
  private var fieldOfView = 0.0
  private var last = -1.0
  private var requested = ""
  private var writer: AVAssetWriter?
  private var input: AVAssetWriterInput?

  func resize(_ ratio: Double) {
    queue.async { self.aspect = ratio }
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
        self.fieldOfView = Double(device.activeFormat.videoFieldOfView) * .pi / 180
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
    guard aspect > 0, time.seconds - last >= 0.049 else { return }
    last = time.seconds
    guard CVPixelBufferLockBaseAddress(image, .readOnly) == kCVReturnSuccess else { return }
    defer { CVPixelBufferUnlockBaseAddress(image, .readOnly) }
    guard CVPixelBufferGetPlaneCount(image) > 0,
          let pixels = CVPixelBufferGetBaseAddressOfPlane(image, 0) else { return }
    let width = CVPixelBufferGetWidthOfPlane(image, 0), height = CVPixelBufferGetHeightOfPlane(image, 0)
    let capacity = 9
    var data = [Double](repeating: 0, count: capacity * 9)
    let count = DengeDetect(pixels.assumingMemoryBound(to: UInt8.self), Int32(width), Int32(height),
      Int32(CVPixelBufferGetBytesPerRowOfPlane(image, 0)), aspect, &data, Int32(capacity))
    // The reported angle spans the long side of the frame.
    let focal = fieldOfView > 0 ? Double(max(width, height)) / 2 / tan(fieldOfView / 2) : 0
    frame?((0..<Int(count)).map { Array(data[($0 * 9)..<($0 * 9 + 9)]) },
      focal / min(Double(width), Double(height) * aspect), time.seconds * 1000)
  }
}
