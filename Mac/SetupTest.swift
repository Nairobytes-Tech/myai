import AppKit
import SwiftUI

@MainActor extension Model {
  // Exercise the QR gate without asking macOS for a permission or making a room.
  func testSetup() -> Bool {
    guard testMode, child == nil else { return false }
    let sample = Model()
    sample.testMode = true
    sample.driver = true
    sample.skydiveOK = true
    sample.accessOK = false
    guard !sample.readyForQR else { return false }
    let host = NSHostingController(rootView: Panel(m: sample))
    let measured = host.sizeThatFits(in: CGSize(width: 358, height: sample.menuHeight))
    guard measured.height < 400, abs(measured.height - host.view.fittingSize.height) < 1 else { return false }
    sample.screenOK = true
    guard sample.readyForQR == !sample.autoListen else { return false }
    sample.accessOK = true
    guard sample.readyForQR, MenuMark.image().isTemplate, MenuMark.image().isValid else { return false }
    let rects = [CGRect(x: 0, y: 0, width: 1512, height: 949),
                 CGRect(x: -1024, y: 40, width: 1024, height: 540),
                 CGRect(x: 80, y: -900, width: 1280, height: 800)]
    for area in rects {
      for x in [area.minX, area.midX + 280, area.maxX] {
        let anchor = CGRect(x: x - 14, y: area.maxY, width: 28, height: 33)
        for height in [310, 440, 580, 700] {
          let result = MenuPlacement.frame(size: CGSize(width: 358, height: height),
                                           anchor: anchor, visible: area)
          guard area.contains(result), result.width == 358 else { return false }
          guard result.maxY == area.maxY - 6 else { return false }
        }
      }
    }
    return true
  }
}
