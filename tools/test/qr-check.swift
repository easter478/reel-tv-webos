import Foundation
import CoreImage
import AppKit
// usage: qr-check file.svg-as-png
let url = URL(fileURLWithPath: CommandLine.arguments[1])
let img = CIImage(contentsOf: url)!
let det = CIDetector(ofType: CIDetectorTypeQRCode, context: nil, options: [CIDetectorAccuracy: CIDetectorAccuracyHigh])!
let f = det.features(in: img) as! [CIQRCodeFeature]
print(f.first?.messageString ?? "NO QR FOUND")
