import AppKit
import CoreImage
import Darwin
import ServiceManagement
import SwiftUI

let pocketdiveSite = URL(string: "https://getpocketdive.vercel.app")!

func privateAddress() -> String? {
  var first: UnsafeMutablePointer<ifaddrs>?
  guard getifaddrs(&first) == 0, let head = first else { return nil }
  defer { freeifaddrs(head) }
  var candidates = [(String, String)]()
  var cur = first
  while let node = cur {
    let item = node.pointee
    cur = item.ifa_next
    guard item.ifa_flags & UInt32(IFF_UP) != 0, let a = item.ifa_addr,
      a.pointee.sa_family == AF_INET
    else { continue }
    var buffer = [CChar](repeating: 0, count: 64)
    guard getnameinfo(a, socklen_t(a.pointee.sa_len), &buffer, 64, nil, 0, NI_NUMERICHOST) == 0
    else { continue }
    let ip = String(cString: buffer)
    let octets = ip.split(separator: ".").compactMap { Int($0) }
    guard octets.count == 4 else { continue }
    if octets[0] == 10 || ip.hasPrefix("192.168.")
      || (octets[0] == 172 && (16...31).contains(octets[1]))
      || (octets[0] == 100 && (64...127).contains(octets[1]))
    {
      candidates.append((String(cString: item.ifa_name), ip))
    }
  }
  return candidates.first { $0.0 == "en0" }?.1 ?? candidates.first { $0.0.hasPrefix("en") }?.1
    ?? candidates.first?.1
}
func makeCode(_ invitation: String) -> NSImage? {
  guard let f = CIFilter(name: "CIQRCodeGenerator") else { return nil }
  f.setValue(Data(invitation.utf8), forKey: "inputMessage")
  f.setValue("M", forKey: "inputCorrectionLevel")
  guard let raw = f.outputImage else { return nil }
  let img = raw.transformed(by: .init(scaleX: 8, y: 8))
  guard let cg = CIContext().createCGImage(img, from: img.extent) else { return nil }
  return NSImage(cgImage: cg, size: img.extent.size)
}
@MainActor final class Model: ObservableObject {
  @Published var browser = false
  var prompt: NSAlert?
  @Published var running = false
  @Published var connected = false
  let listening = Listening()
  @Published var autoListen = UserDefaults.standard.object(forKey: "autoListen") as? Bool ?? true {
    didSet {
      UserDefaults.standard.set(autoListen, forKey: "autoListen")
      if !autoListen { listening.finish() } else if voice { listening.start(remote: true) }
    }
  }
  @Published var voice = false
  @Published var level = 0
  @Published var delay = ""
  @Published var address = privateAddress() ?? "No private network"
  @Published var peer = Host.current().localizedName ?? "This Mac"
  @Published var notice = ""
  @Published var driver = Inputs.cable != nil
  @Published var login = SMAppService.mainApp.status == .enabled
  @Published var qr: NSImage?
  @Published var automatic = UserDefaults.standard.object(forKey: "automatic") as? Bool ?? true {
    didSet {
      UserDefaults.standard.set(automatic, forKey: "automatic")
      route()
    }
  }
  var status: String {
    if browser { return connected ? "Browser connected" : "Connecting" }
    return running ? (connected ? "Connected" : "Sharing") : "Off"
  }
  var child: Process?
  var input: Pipe?
  var updateIcon: (() -> Void)?
  var testMode = false
  var webReady = false
  func refresh() {
    driver = Inputs.cable != nil
    login = SMAppService.mainApp.status == .enabled
    if notice.hasPrefix("Allow Screen Recording")
      && CGPreflightScreenCaptureAccess()
    {
      notice = ""
    }
    if !running && !browser { address = privateAddress() ?? "No private network" }
    if driver && notice.hasPrefix("Restart your Mac") {
      notice = ""
    }
    if !driver && notice.isEmpty &&
      FileManager.default.fileExists(atPath: "/Library/Audio/Plug-Ins/HAL/BlackHole2ch.driver") {
      notice = "Restart your Mac to finish audio setup."
    }
  }
  func installDriver() {
    guard !driver, let url = Bundle.main.url(forResource: "BlackHole2ch", withExtension: "pkg")
    else { return }
    NSWorkspace.shared.open(url)
  }
  func openPocketdive() {
    NSWorkspace.shared.open(pocketdiveSite)
  }
  func connectBrowser(_ url: URL) {
    guard let u = URLComponents(url: url, resolvingAgainstBaseURL: false),
      u.scheme == "pocketdive-voice", u.host == "connect", u.path == "/",
      u.user == nil, u.password == nil, u.port == nil, u.query == nil,
      let key = u.fragment, key.utf8.count == 64,
      key.allSatisfy({ $0.isASCII && $0.isHexDigit })
    else { return }
    guard child == nil else {
      showMessage("Pocketdive is busy", "End your current session or switch off private sharing before connecting Pocketdive.")
      return
    }
    driver = Inputs.cable != nil
    guard driver || testMode else {
      showMessage("Voice needs BlackHole 2ch", "Use Controls in the Pocketdive menu to install the driver when you’re ready. Your screens and phone camera work without it.")
      return
    }
    notice = ""
    browser = true
    launch(["-panel", "-web-voice"] + (testMode ? ["-demo"] : []), key: key)
  }
  func showMessage(_ title: String, _ detail: String) {
    guard !testMode else { return }
    let a = NSAlert()
    a.messageText = title
    a.informativeText = detail
    a.addButton(withTitle: "OK")
    NSApp.activate(ignoringOtherApps: true)
    a.runModal()
  }
  func confirmBrowser(_ code: String) {
    guard browser, let p = child, code.count == 6,
      code.allSatisfy({ $0.isNumber && $0.isASCII }) else { return }
    if testMode {
      guard p.arguments == ["-panel", "-web-voice", "-demo"] else { stop(); return }
    } else {
      let alert = NSAlert()
      alert.messageText = "Connect phone voice to this Mac?"
      alert.informativeText = "Check that Pocketdive shows " + code.prefix(3) + " " + code.suffix(3) +
        ". When you unmute the phone, Pocketdive can switch your Mac input to BlackHole and start Skydive using your menu settings. Other apps using that input may hear you. Mute to stop."
      alert.addButton(withTitle: "Cancel")
      alert.addButton(withTitle: "Allow this session")
      prompt = alert
      NSApp.activate(ignoringOtherApps: true)
      let allowed = alert.runModal() == .alertSecondButtonReturn
      prompt = nil
      guard child === p else { return }
      guard allowed else { stop(); return }
    }
    do { try input?.fileHandleForWriting.write(contentsOf: Data(("allow " + code + "\n").utf8)) }
    catch { stop() }
  }
  func route() {
    if testMode { return }
    if !voice { listening.finish() }
    if voice && automatic {
      if !Inputs.activate() { notice = "Couldn’t select BlackHole. Check Sound → Input." }
    } else {
      Inputs.restore()
    }
  }
  func clearSession() {
    voice = false
    route()
    level = 0
    delay = ""
    connected = false
    peer = Host.current().localizedName ?? "This Mac"
    updateIcon?()
  }
  func stop() {
    let p = child
    child = nil
    try? input?.fileHandleForWriting.close()
    input = nil
    if p?.isRunning == true { p?.terminate() }
    qr = nil
    running = false
    browser = false
    webReady = false
    if let prompt { NSApp.abortModal(); prompt.window.close() }
    clearSession()
  }
  func share(_ on: Bool) {
    notice = ""
    guard on else {
      UserDefaults.standard.set(false, forKey: "resumeSharing")
      stop()
      return
    }
    guard child == nil else { return }
    guard let ip = testMode ? "127.0.0.1" : privateAddress() else {
      notice = "Connect to a private network and try again."
      return
    }
    address = ip
    launch(testMode ? ["-panel", "-demo"] : ["-panel", "-ip", ip])
  }
  private func launch(_ arguments: [String], key: String? = nil) {
    let p = Process()
    let pipe = Pipe()
    let control = Pipe()
    p.executableURL = Bundle.main.bundleURL.appendingPathComponent("Contents/Helpers/relay-host")
    p.arguments = arguments
    p.standardOutput = pipe
    p.standardInput = control
    p.standardError = FileHandle.nullDevice
    p.terminationHandler = { [weak self] task in
      Task { @MainActor in
        guard let self, self.child === task else { return }
        let web = self.browser
        self.stop()
        if web { return }
        self.notice =
          "Couldn’t run the host. Stop any Terminal copy of Pocketdive and check Keychain access, then turn sharing on again."
      }
    }
    do {
      try p.run()
      child = p
      input = control
      if let key { try control.fileHandleForWriting.write(contentsOf: Data((key + "\n").utf8)) }
      Task { [weak self] in
        do {
          for try await line in pipe.fileHandleForReading.bytes.lines {
            guard let self, self.child === p else { return }
            self.event(line)
          }
        } catch { if self?.child === p { self?.stop() } }
      }
    } catch { stop(); notice = "The host helper couldn’t start. Reinstall Pocketdive." }
  }
  func event(_ line: String) {
    let parts = line.split(separator: " ", maxSplits: 1)
    guard parts.count == 2 else { return }
    let value = String(parts[1])
    switch parts[0] {
    case "web": webReady = browser && value == "ready"
    case "confirm": confirmBrowser(value)
    case "ready":
      guard !browser else { return }
      qr = makeCode(value)
      if !testMode { UserDefaults.standard.set(true, forKey: "resumeSharing") }
      running = true
      updateIcon?()
      if !testMode && !CGPreflightScreenCaptureAccess() {
        notice = "Allow Screen Recording in Controls to share the Mac’s display."
      }
    case "session":
      if value == "-" {
        clearSession()
      } else {
        peer = browser ? "iPhone browser" : "iPhone · " + value
        connected = true
        updateIcon?()
      }
    case "voice":
      voice = value == "1"
      level = 0
      route()
      if voice && autoListen && !testMode { listening.start(remote: true) }
      updateIcon?()
    case "peak": level = min(18, Int(18 * sqrt(Double(value).map { $0 / 32768 } ?? 0)))
    case "delay": delay = value + " ms"
    case "error":
      switch value {
      case "audio": notice = "Voice unavailable. Check BlackHole in Controls."
      case "access": notice = "Allow Pocketdive in Accessibility, then retry."
      default: notice = "Allow Pocketdive in Screen Recording, then quit and reopen Pocketdive."
      }
    default: break
    }
  }
  func setLogin(_ enabled: Bool) {
    do {
      if enabled {
        try SMAppService.mainApp.register()
      } else {
        try SMAppService.mainApp.unregister()
      }
      refresh()
      if SMAppService.mainApp.status == .requiresApproval {
        notice = "Approve Pocketdive in System Settings → Login Items."
      }
    } catch { notice = "Install Pocketdive in Applications to use Open at login." }
  }
  func permissions(_ access: Bool) {
    if access {
      _ = AXIsProcessTrustedWithOptions(["AXTrustedCheckOptionPrompt": true] as CFDictionary)
    } else {
      _ = CGRequestScreenCaptureAccess()
    }
    let key = access ? "Accessibility" : "ScreenCapture"
    NSWorkspace.shared.open(
      URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_" + key)!)
  }
  func shortcut(_ voice: Bool) {
    guard AXIsProcessTrusted() else {
      notice = "Allow Accessibility in Controls to send shortcuts."
      return
    }
    if voice {
      listening.toggle()
      return
    }
    NSApp.hide(nil)
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
      for down in [true, false] {
        let e = CGEvent(keyboardEventSource: nil, virtualKey: 49, keyDown: down)
        e?.flags = .maskControl
        e?.post(tap: .cghidEventTap)
      }
    }
  }
}
@MainActor final class AppDelegate: NSObject, NSApplicationDelegate {
  let model = Model(), pop = NSPopover()
  var item: NSStatusItem!
  func applicationDidFinishLaunching(_ n: Notification) {
    model.testMode = CommandLine.arguments.contains("--self-test")
    if model.testMode {
      model.share(true)
      DispatchQueue.main.asyncAfter(deadline: .now() + 3) {
        let m = self.model
        let ready = m.running && m.qr != nil && m.driver == (Inputs.cable != nil)
        m.event("session 127.0.0.1")
        m.event("delay 23")
        m.event("voice 1")
        m.event("peak 16384")
        let meter = m.connected && m.voice && m.level > 0 && m.delay == "23 ms"
        m.event("session -")
        let brand = Bundle.main.object(forInfoDictionaryKey: "CFBundleName") as? String
        let art = Bundle.main.url(forResource: "sky", withExtension: "webp").flatMap { NSImage(contentsOf: $0) }
        let ok = ready && meter && !m.connected && !m.voice && m.level == 0 && m.delay.isEmpty
          && brand == "Pocketdive" && art?.isValid == true
        print("BlackHole detected:", m.driver)
        self.model.stop()
        print(ok ? "PASS: helper, pipe, ready, QR and Pocketdive artwork" : "FAIL")
        guard ok else { exit(1) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 12) {
          print("FAIL: browser voice timeout")
          exit(1)
        }
        Task { @MainActor in
          do {
            try await m.testVoice()
            print("PASS: synthetic browser authentication, voice meter, mute and disconnect")
            exit(0)
          } catch {
            print("FAIL: synthetic browser voice")
            exit(1)
          }
        }
      }
      return
    }
    model.listening.report = { [weak self] text in self?.model.notice = text }
    if !model.listening.register() {
      model.notice = "Control–Option–Space is in use by another app."
    }
    Inputs.restore()
    item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    item.button?.target = self
    item.button?.action = #selector(toggle)
    model.updateIcon = { [weak self] in self?.icon() }
    icon()
    pop.behavior = .transient
    pop.animates = false
    pop.contentViewController = NSHostingController(rootView: Panel(m: model))
    let center = NSWorkspace.shared.notificationCenter
    for event in [NSWorkspace.willSleepNotification, NSWorkspace.sessionDidResignActiveNotification] {
      center.addObserver(self, selector: #selector(stopBrowser), name: event, object: nil)
    }
    DistributedNotificationCenter.default().addObserver(
      self, selector: #selector(stopBrowser), name: Notification.Name("com.apple.screenIsLocked"), object: nil)

    if (model.login || CommandLine.arguments.contains("--resume"))
      && UserDefaults.standard.bool(forKey: "resumeSharing")
    {
      model.share(true)
    } else if !model.browser {
      toggle()
    }
  }
  @objc func stopBrowser() {
    if model.browser { model.stop() }
  }
  func application(_ app: NSApplication, open urls: [URL]) {
    if let url = urls.first, !CommandLine.arguments.contains("--self-test") {
      model.connectBrowser(url)
    }
  }
  func icon() {
    item.button?.image = NSImage(
      systemSymbolName: model.voice
        ? "mic.fill"
        : model.connected
          ? "iphone.gen3"
          : model.running ? "rectangle.connected.to.line.below" : "rectangle.dashed",
      accessibilityDescription: "Pocketdive")
    item.button?.toolTip = "Pocketdive · " + model.status
  }
  @objc func toggle() {
    if pop.isShown {
      pop.performClose(nil)
      return
    }
    model.refresh()
    if let b = item.button {
      pop.show(relativeTo: b.bounds, of: b, preferredEdge: .minY)
      pop.contentViewController?.view.window?.makeKey()
    }
  }
  func applicationShouldHandleReopen(_ s: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
    if !pop.isShown { toggle() }
    return true
  }
  func applicationWillTerminate(_ n: Notification) { model.stop() }
}
@main struct Main {
  @MainActor static func main() {
    let app = NSApplication.shared
    let delegate = AppDelegate()
    app.delegate = delegate
    app.setActivationPolicy(.accessory)
    withExtendedLifetime(delegate) { app.run() }
  }
}
