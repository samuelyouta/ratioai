import Foundation
import Capacitor
import AVFoundation

/// Live camera behind the web view, so the Log screen is the viewfinder.
/// WKWebView's getUserMedia preview stays black on recent iOS versions.
@objc(MealCameraPlugin)
public class MealCameraPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MealCameraPlugin"
    public let jsName = "MealCamera"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "capture", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "flip", returnType: CAPPluginReturnPromise)
    ]

    private let session = AVCaptureSession()
    private let photoOutput = AVCapturePhotoOutput()
    private let sessionQueue = DispatchQueue(label: "ratioai.meal-camera")
    private var previewLayer: AVCaptureVideoPreviewLayer?
    private var position: AVCaptureDevice.Position = .back
    private var photoDelegate: PhotoSaver?
    private var configured = false

    @objc func start(_ call: CAPPluginCall) {
        position = call.getString("facing") == "user" ? .front : .back
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized:
            openSession(call)
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .video) { granted in
                if granted {
                    self.openSession(call)
                } else {
                    call.reject("denied")
                }
            }
        default:
            call.reject("denied")
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        sessionQueue.async {
            if self.session.isRunning {
                self.session.stopRunning()
            }
            DispatchQueue.main.async {
                self.removePreview()
                call.resolve()
            }
        }
    }

    @objc func capture(_ call: CAPPluginCall) {
        sessionQueue.async {
            guard self.session.isRunning else {
                call.reject("Camera is not running")
                return
            }
            let settings = AVCapturePhotoSettings()
            let saver = PhotoSaver { result in
                self.photoDelegate = nil
                switch result {
                case .success(let base64):
                    call.resolve(["base64": base64])
                case .failure(let error):
                    call.reject(error.localizedDescription)
                }
            }
            self.photoDelegate = saver
            self.photoOutput.capturePhoto(with: settings, delegate: saver)
        }
    }

    @objc func flip(_ call: CAPPluginCall) {
        position = position == .back ? .front : .back
        sessionQueue.async {
            self.reconfigure()
            call.resolve(["facing": self.position == .front ? "user" : "environment"])
        }
    }

    private func openSession(_ call: CAPPluginCall) {
        sessionQueue.async {
            self.reconfigure()
            if !self.session.isRunning {
                self.session.startRunning()
            }
            DispatchQueue.main.async {
                self.showPreview()
                call.resolve()
            }
        }
    }

    private func reconfigure() {
        session.beginConfiguration()
        session.sessionPreset = .photo
        for input in session.inputs {
            session.removeInput(input)
        }
        if !configured {
            if session.canAddOutput(photoOutput) {
                session.addOutput(photoOutput)
            }
            configured = true
        }
        if let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: position),
           let input = try? AVCaptureDeviceInput(device: device),
           session.canAddInput(input) {
            session.addInput(input)
        }
        session.commitConfiguration()
    }

    private func showPreview() {
        guard let webView = bridge?.webView, let parent = webView.superview else { return }
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear

        let layer = previewLayer ?? AVCaptureVideoPreviewLayer(session: session)
        layer.session = session
        layer.videoGravity = .resizeAspectFill
        layer.frame = parent.bounds
        if let connection = layer.connection, connection.isVideoOrientationSupported {
            connection.videoOrientation = .portrait
        }
        if layer.superlayer == nil {
            parent.layer.insertSublayer(layer, at: 0)
        }
        previewLayer = layer
    }

    private func removePreview() {
        previewLayer?.removeFromSuperlayer()
        previewLayer = nil
        guard let webView = bridge?.webView else { return }
        webView.isOpaque = true
        webView.backgroundColor = .black
        webView.scrollView.backgroundColor = .black
    }
}

private final class PhotoSaver: NSObject, AVCapturePhotoCaptureDelegate {
    private let done: (Result<String, Error>) -> Void

    init(done: @escaping (Result<String, Error>) -> Void) {
        self.done = done
    }

    func photoOutput(
        _ output: AVCapturePhotoOutput,
        didFinishProcessingPhoto photo: AVCapturePhoto,
        error: Error?
    ) {
        if let error {
            done(.failure(error))
            return
        }
        guard let data = photo.fileDataRepresentation() else {
            done(.failure(NSError(domain: "MealCamera", code: 1, userInfo: [
                NSLocalizedDescriptionKey: "No photo data"
            ])))
            return
        }
        done(.success(data.base64EncodedString()))
    }
}
