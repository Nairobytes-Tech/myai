import AppKit

enum MenuPlacement {
  // AppKit and the panel use bottom-left screen coordinates, even on displays
  // to the left of, above or below the primary one.
  static func frame(size: CGSize, anchor: CGRect, visible: CGRect, avoid: CGRect?) -> CGRect {
    let area = visible.insetBy(dx: 6, dy: 6)
    let width = min(size.width, area.width)
    let height = min(size.height, area.height)
    let x = max(area.minX, min(floor(anchor.midX - width / 2), area.maxX - width))
    let top = min(area.maxY, anchor.minY)
    var frame = CGRect(x: x, y: max(area.minY, top - height), width: width, height: height)
    guard let avoid, frame.intersects(avoid) else { return frame }
    let right = avoid.maxX + 6, left = avoid.minX - width - 6
    // Prefer sliding along the same menu bar, keeping the button over the panel.
    if right + width <= area.maxX && right <= anchor.midX {
      frame.origin.x = right
    } else if left >= area.minX && left + width >= anchor.midX {
      frame.origin.x = left
    } else if avoid.minY - 6 - height >= area.minY {
      frame.origin.y = avoid.minY - 6 - height
    } else if right + width <= area.maxX {
      frame.origin.x = right
    } else if left >= area.minX {
      frame.origin.x = left
    }
    return frame
  }

  // Only the bounds of Skydive's floating controls are relevant. Never capture
  // pixels, read titles or move the other application's windows.
  @MainActor static func launcher(on screen: NSScreen) -> CGRect? {
    guard let pid = NSRunningApplication.runningApplications(withBundleIdentifier: "com.openai.sky.dive")
      .first?.processIdentifier, let top = NSScreen.screens.first?.frame.maxY,
      let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements],
                                               kCGNullWindowID) as? [[String: Any]] else { return nil }
    var obstacle = CGRect.null
    for info in windows {
      guard info[kCGWindowOwnerPID as String] as? pid_t == pid,
        let layer = info[kCGWindowLayer as String] as? Int, layer > NSWindow.Level.statusBar.rawValue,
        let bounds = info[kCGWindowBounds as String] as? [String: Any],
        let rect = CGRect(dictionaryRepresentation: bounds as CFDictionary) else { continue }
      let frame = CGRect(x: rect.minX, y: top - rect.maxY, width: rect.width, height: rect.height)
      if screen.frame.intersects(frame), frame.maxY >= screen.visibleFrame.maxY - 60,
        frame.height < 260 { obstacle = obstacle.union(frame) }
    }
    return obstacle.isNull ? nil : obstacle
  }
}
