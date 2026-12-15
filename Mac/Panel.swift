import AppKit
import SwiftUI

private let blue = Color(red: 0.23, green: 0.57, blue: 1)
private let ink = Color(red: 0.05, green: 0.098, blue: 0.17)
private let sky = Bundle.main.url(forResource: "sky", withExtension: "webp").flatMap { NSImage(contentsOf: $0) }

struct Panel: View {
  @ObservedObject var m: Model
  @State private var pair = false
  @State private var legacy = false
  private var native: Bool { !m.browser && (legacy || m.running) }

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      if !pair {
        ZStack(alignment: .leading) {
          Color.blue
          if let sky { Image(nsImage: sky).resizable().scaledToFill() }
          LinearGradient(colors: [ink.opacity(0.6), .clear], startPoint: .leading, endPoint: .trailing)
          VStack(alignment: .leading, spacing: 5) {
            Text("Pocketdive").font(.system(size: 25, weight: .bold, design: .rounded))
            Text(native ? "Private iPhone app" : "Skydive in your pocket.").font(.callout.weight(.medium))
          }.padding(20)
        }.frame(width: 362, height: 164).clipped()
      }
      VStack(alignment: .leading, spacing: 13) {
        if pair, let qr = m.qr, m.running {
          VStack(spacing: 12) {
            Text("Pair in the Pocketdive app").font(.headline)
            Image(nsImage: qr).interpolation(.none).resizable().frame(width: 208, height: 208)
              .padding(12).background(.white, in: .rect(cornerRadius: 14))
            Text("In the iPhone app, choose Pair a computer, then Scan QR code. This code is reusable. Keep it private.")
              .multilineTextAlignment(.center).foregroundStyle(.secondary)
            Button("Done") { pair = false }.keyboardShortcut(.cancelAction)
          }.frame(maxWidth: .infinity)
        } else {
          if native {
            HStack {
              Text("Private sharing").font(.headline)
              Spacer()
              Text(m.status).foregroundStyle(.secondary)
              Toggle("Sharing", isOn: Binding(get: { m.running }, set: { m.share($0) }))
                .labelsHidden().toggleStyle(.switch).controlSize(.small)
            }
            HStack {
              VStack(alignment: .leading) {
                Text(m.peer).lineLimit(1)
                Text(m.address).font(.system(size: 12, design: .monospaced)).foregroundStyle(.secondary)
              }
              Spacer()
              Text(m.delay).foregroundStyle(blue)
            }
            Text("Use the same Wi-Fi or a VPN that reaches this Mac.").font(.callout).foregroundStyle(.secondary)
            action("Pair iPhone app", "qrcode") { pair = true }.disabled(m.qr == nil || !m.running)
          } else if m.browser {
            Label(m.status, systemImage: "iphone.gen3").font(.headline)
            Text("Keep the Pocketdive tab open. End the session there to stop screen and camera sharing.")
              .font(.callout).foregroundStyle(.secondary)
            action("Disconnect voice", "mic.slash.fill") { m.stop() }
          } else {
            Text("Pair your iPhone").font(.system(size: 16, weight: .semibold))
            Text("Open the site on this Mac. Scan the code with your iPhone camera and open the link in Safari.")
              .foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            action("Open Pocketdive", "arrow.up.right.square") { m.openPocketdive() }
          }
          HStack {
            Image(systemName: m.voice ? "mic.fill" : "mic.slash").foregroundStyle(m.voice ? blue : Color.gray)
            Text(m.voice ? "Phone mic live" : "Phone mic off")
            Spacer()
            HStack(spacing: 3) {
              ForEach(0..<18) { i in
                Capsule().fill(i < m.level ? blue : Color.white.opacity(0.18)).frame(
                  width: 4, height: CGFloat([6, 10, 15, 12, 18, 9][i % 6]))
              }
            }
          }.padding(12).background(.white.opacity(0.07), in: .rect(cornerRadius: 12))
          if !m.notice.isEmpty {
            Text(m.notice).font(.callout).foregroundStyle(.orange).fixedSize(horizontal: false, vertical: true)
          }
          HStack {
            Label("BlackHole 2ch", systemImage: "waveform")
            Spacer()
            if m.driver { Text("Installed").foregroundStyle(.secondary) }
            else { Button("Install…") { m.installDriver() }.controlSize(.small) }
          }
          setting("Switch microphone on Talk", $m.automatic)
          setting("Start Skydive on Talk", $m.autoListen)
          setting("Reopen at login", Binding(get: { m.login }, set: { m.setLogin($0) }))
          Divider()
          HStack {
            Menu("Controls") {
              Button("Open Skydive  ⌃Space") { m.shortcut(false) }
              Button("Toggle Skydive voice  ⌃⌥Space") { m.shortcut(true) }
              Divider()
              if !m.driver { Button("Install BlackHole…") { m.installDriver() } }
              Button("Screen Recording…") { m.permissions(false) }
              Button("Accessibility…") { m.permissions(true) }
            }.menuStyle(.borderlessButton).fixedSize()
            Spacer()
            if !m.browser && !m.running {
              Button(native ? "Use browser" : "iPhone app") { legacy.toggle() }
                .buttonStyle(.plain).foregroundStyle(blue)
              Spacer()
            }
            Button("Quit Pocketdive") { NSApp.terminate(nil) }.buttonStyle(.plain).foregroundStyle(.secondary)
          }
        }
      }.padding(19)
    }.frame(width: 362).background(ink).foregroundStyle(.white).preferredColorScheme(.dark)
      .toggleStyle(.switch).controlSize(.small).tint(blue)
      .onDisappear { pair = false }
      .onChange(of: m.running) { _, _ in pair = false }
      .onChange(of: m.browser) { _, value in if value { legacy = false } }
  }

  private func setting(_ title: String, _ value: Binding<Bool>) -> some View {
    HStack {
      Text(title)
      Spacer()
      Toggle(title, isOn: value).labelsHidden().accessibilityLabel(title)
    }
  }

  func action(_ title: String, _ icon: String, _ perform: @escaping () -> Void) -> some View {
    Button(action: perform) {
      Label(title, systemImage: icon).font(.headline).frame(maxWidth: .infinity)
        .padding(.vertical, 11).background(Color(red: 0.04, green: 0.36, blue: 0.8), in: .capsule)
    }.buttonStyle(.plain)
  }
}
