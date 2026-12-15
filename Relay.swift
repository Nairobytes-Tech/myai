import AVFoundation
import SwiftUI
import VisionKit

let lime = Color(red: 0.76, green: 0.97, blue: 0.43)
let ink = Color(red: 0.055, green: 0.063, blue: 0.075)
let panel = Color.white.opacity(0.065)
let args = CommandLine.arguments
@main struct Relay: App {
  var body: some Scene { WindowGroup { Home().preferredColorScheme(.dark) } }
}
struct Wallpaper: View {
  var pc: Bool
  var body: some View {
    Canvas { c, s in
      for i in 0..<13 {
        let f = CGFloat(i) / 12
        var p = Path()
        p.move(to: CGPoint(x: 0, y: s.height * (f * 1.55 - 0.48)))
        p.addCurve(
          to: CGPoint(x: s.width, y: s.height * (f * 1.65 - 0.68)),
          control1: CGPoint(x: s.width * 0.44, y: s.height * (f * 2 + 0.28)),
          control2: CGPoint(x: s.width * 0.53, y: s.height * (f * 1.6 - 1)))
        p.addLine(to: CGPoint(x: s.width, y: s.height))
        p.addLine(to: CGPoint(x: 0, y: s.height))
        let hue: Double = (pc ? 0.72 : 0.39) + Double(f) * 0.22
        c.fill(
          p,
          with: .linearGradient(
            Gradient(colors: [
              Color(hue: hue, saturation: 0.74, brightness: 0.32),
              Color(hue: hue - 0.04, saturation: 0.51, brightness: 1 - Double(f) * 0.42),
              Color(hue: hue, saturation: 0.93, brightness: 0.29),
            ]), startPoint: .zero, endPoint: CGPoint(x: s.width, y: s.height * 0.7)))
      }
    }.background(pc ? Color.indigo : Color.teal)
  }
}
struct Monitor: View {
  let i: Int
  var body: some View {
    VStack(spacing: 0) {
      Wallpaper(pc: i == 1).frame(width: 82, height: 51).clipShape(.rect(cornerRadius: 4))
        .padding(3).background(.black, in: .rect(cornerRadius: 6)).overlay(
          RoundedRectangle(cornerRadius: 6).stroke(.gray))
      if i != 0 { Rectangle().fill(.gray).frame(width: 11, height: 7) }
      Capsule().fill(
        .linearGradient(colors: [.gray, .white, .gray], startPoint: .leading, endPoint: .trailing)
      ).frame(width: i == 0 ? 99 : 38, height: 4)
    }.frame(width: 100).saturation(i == 2 ? 0 : 1).opacity(i == 2 ? 0.45 : 1)
  }
}
struct Home: View {
  @StateObject var link = Link()
  @State var pair = false
  @State var scan = false
  @State var code = ""
  @State var remove: Peer?
  @State var privacy = false
  @Environment(\.scenePhase) var phase
  var body: some View {
    ZStack {
      ink.ignoresSafeArea()
      if let p = link.selected { session(p) } else { devices }
      if privacy { ink.ignoresSafeArea() }
    }.buttonStyle(.plain).tint(lime)
      .onChange(of: phase) {
        privacy = phase != .active
        if phase != .active { link.mute() }
        if phase == .background { link.close() }
      }
      .onReceive(NotificationCenter.default.publisher(for: AVAudioSession.interruptionNotification))
    { _ in link.mute() }
      .sheet(
        isPresented: $pair,
        onDismiss: {
          code = ""
          scan = false
        }
      ) { pairing }
      .alert(
        "Relay", isPresented: Binding(get: { !link.alert.isEmpty }, set: { _ in link.alert = "" })
      ) {
        Button("OK") { link.alert = "" }
      } message: {
        Text(link.alert)
      }
      .confirmationDialog(
        "Forget this computer?",
        isPresented: Binding(get: { remove != nil }, set: { if !$0 { remove = nil } }),
        presenting: remove
      ) { p in
        Button("Forget " + p.name, role: .destructive) {
          link.save(link.list.filter { $0.id != p.id })
        }
      }
      .task {
        #if targetEnvironment(simulator)
          if let s = args.last, let p = Peer(s), p.ip == "127.0.0.1" { link.connect(p) }
        #endif
      }
  }
  var pairing: some View {
    VStack(alignment: .leading, spacing: 18) {
      HStack {
        Text("Pair a computer").font(.title.bold())
        Spacer()
        Button("Close") { pair = false }
      }
      if scan {
        Scan {
          code = $0
          scan = false
        }.clipShape(.rect(cornerRadius: 22))
        Button("Enter manually") { scan = false }
      } else {
        Text(
          "Choose Pair iPhone in the Relay menu on your Mac, or use the invitation from your PC."
        )
        .foregroundStyle(.secondary)
        if DataScannerViewController.isSupported {
          Button {
            Task {
              if await AVCaptureDevice.requestAccess(for: .video),
                DataScannerViewController.isAvailable
              {
                scan = true
              } else {
                pair = false
                link.alert = "Camera unavailable. Paste the invitation instead."
              }
            }
          } label: {
            Label("Scan QR code", systemImage: "qrcode.viewfinder").frame(maxWidth: .infinity)
              .padding().background(panel, in: .capsule)
          }
        }
        SecureField("Paste R1 invitation", text: $code).autocorrectionDisabled()
          .textInputAutocapitalization(.never).padding().background(
            panel, in: .rect(cornerRadius: 14))
        if let p = Peer(code) {
          Text(p.name + " · " + p.ip).font(.headline)
          Text("Only pair a computer you trust.").foregroundStyle(.secondary)
          Button {
            link.add(code)
            pair = false
          } label: {
            Text("Save computer").bold().frame(maxWidth: .infinity).padding().background(
              lime, in: .capsule
            ).foregroundStyle(ink)
          }
        } else if !code.isEmpty {
          Text("Paste the full invitation starting with R1.").foregroundStyle(.orange)
        }
        Spacer()
      }
    }.padding(24).padding(.top, 12).presentationDragIndicator(.visible)
  }
  var devices: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack {
        Image(systemName: "rectangle.connected.to.line.below").foregroundStyle(lime)
        Text("Relay").bold()
        Spacer()
        Button {
          pair = true
        } label: {
          Image(systemName: "plus").bold().frame(width: 44, height: 44).background(
            panel, in: .circle)
        }.accessibilityLabel("Pair computer")
      }.font(.title3)
      Text("Computers").font(.system(size: 38, weight: .bold)).tracking(-1).padding(.top, 25)
      Text(
        link.list.isEmpty
          ? "No paired computers" : String(link.list.count) + " paired · Tap to connect"
      ).font(.subheadline).foregroundStyle(.secondary).padding(.vertical, 12)
      ScrollView {
        VStack(spacing: 14) {
          if link.list.isEmpty {
            VStack(spacing: 20) {
              HStack(spacing: 6) {
                Monitor(i: 0)
                Monitor(i: 1)
              }.padding(.top, 45)
              Text("Connect your first computer").font(.title3.bold())
              Text("Pair a Mac or Windows PC to see its screen and send your voice.")
                .foregroundStyle(.secondary).multilineTextAlignment(.center).padding(
                  .horizontal, 14)
            }.padding(.bottom, 20)
          }
          ForEach(link.list) { p in
            Button {
              link.connect(p)
            } label: {
              HStack(spacing: 14) {
                Monitor(i: p.os == "darwin" ? 0 : 1)
                VStack(alignment: .leading, spacing: 6) {
                  Text(p.name).font(.headline).lineLimit(2)
                  Text(p.os == "darwin" ? "macOS" : "Windows").font(.subheadline).foregroundStyle(
                    .secondary)
                  Text(p.ip).font(.caption.monospacedDigit()).foregroundStyle(lime)
                }
                Spacer(minLength: 0)
                Image(systemName: "chevron.right").foregroundStyle(.secondary).font(
                  .footnote.bold())
              }.padding(.horizontal, 16).frame(minHeight: 119).background(
                panel, in: .rect(cornerRadius: 22))
            }.contextMenu { Button("Forget computer", role: .destructive) { remove = p } }
          }
          Button {
            pair = true
          } label: {
            Label("Pair a computer", systemImage: "plus.circle").font(.headline).frame(
              maxWidth: .infinity
            ).padding().foregroundStyle(ink).background(lime, in: .capsule)
          }
        }.padding(.top, 12)
      }
      Label("Private connection", systemImage: "lock.fill").font(.footnote).foregroundStyle(
        .secondary
      ).frame(maxWidth: .infinity).padding()
    }.padding(.horizontal, 20).padding(.top, 10)
  }
  func session(_ p: Peer) -> some View {
    GeometryReader { proxy in
      let vertical = proxy.size.height > proxy.size.width
      let w = max(proxy.size.width, proxy.size.height)
      let h = min(proxy.size.width, proxy.size.height)
      ZStack {
        Color.black
        if let frame = link.image {
          RemoteCanvas(frame: frame).id(p.id)
        } else {
          ProgressView().tint(.white)
        }
        HStack {
          Button {
            link.close()
          } label: {
            Image(systemName: "xmark").font(.system(size: 18, weight: .semibold))
              .frame(width: 46, height: 46).background(.black.opacity(0.66), in: Circle())
              .overlay(Circle().stroke(.white.opacity(0.28)))
          }.accessibilityLabel("Close")
          Spacer()
          Button {
            Task { await link.toggle() }
          } label: {
            Image(systemName: link.speaking ? "mic.fill" : "mic.slash.fill")
              .font(.system(size: 22, weight: .semibold))
              .foregroundStyle(link.speaking ? ink : Color.white)
              .frame(width: 56, height: 56)
              .background(link.speaking ? lime : Color.black.opacity(0.72), in: Circle())
              .overlay(Circle().stroke(link.speaking ? lime : .white.opacity(0.42)))
          }.accessibilityLabel(link.speaking ? "Mute" : "Unmute")
            .keyboardShortcut(.space, modifiers: [.control, .option]).disabled(link.image == nil)
        }.padding(.horizontal, 28).padding(.bottom, 32).frame(
          maxHeight: .infinity, alignment: .bottom)
      }.frame(width: w, height: h).rotationEffect(.degrees(vertical ? 90 : 0))
        .position(x: proxy.size.width / 2, y: proxy.size.height / 2)
    }.ignoresSafeArea().statusBarHidden().persistentSystemOverlays(.hidden)
  }
}

// The scroll view never posts pointer or keyboard events to the host.
struct RemoteCanvas: UIViewRepresentable {
  let frame: UIImage
  func makeUIView(context: Context) -> DesktopScroll { DesktopScroll() }
  func updateUIView(_ view: DesktopScroll, context: Context) { view.display(frame) }
}
final class DesktopScroll: UIScrollView, UIScrollViewDelegate {
  let picture = UIImageView()
  var source = CGSize.zero
  var viewport = CGSize.zero
  override init(frame: CGRect) {
    super.init(frame: frame)
    delegate = self
    contentInsetAdjustmentBehavior = .never
    showsHorizontalScrollIndicator = false
    showsVerticalScrollIndicator = false
    bouncesZoom = true
    maximumZoomScale = 6
    minimumZoomScale = 1
    picture.contentMode = .scaleAspectFit
    addSubview(picture)
    let tap = UITapGestureRecognizer(target: self, action: #selector(fitOrFill(_:)))
    tap.numberOfTapsRequired = 2
    addGestureRecognizer(tap)
  }
  required init?(coder: NSCoder) { fatalError() }
  func display(_ image: UIImage) {
    picture.image = image
    if source != image.size {
      source = image.size
      viewport = .zero
      setNeedsLayout()
    }
  }
  override func layoutSubviews() {
    super.layoutSubviews()
    guard source.width > 0, source.height > 0, bounds.width > 0, bounds.height > 0,
      viewport != bounds.size
    else { return }
    viewport = bounds.size
    setZoomScale(1, animated: false)
    let ratio = min(bounds.width / source.width, bounds.height / source.height)
    picture.frame = CGRect(
      origin: .zero, size: CGSize(width: source.width * ratio, height: source.height * ratio))
    contentSize = picture.frame.size
    centerImage()
    contentOffset = CGPoint(x: -contentInset.left, y: -contentInset.top)
  }
  func viewForZooming(in scrollView: UIScrollView) -> UIView? { picture }
  func scrollViewDidZoom(_ scrollView: UIScrollView) { centerImage() }
  func centerImage() {
    let x = max(0, (bounds.width - picture.frame.width) / 2)
    let y = max(0, (bounds.height - picture.frame.height) / 2)
    contentInset = UIEdgeInsets(top: y, left: x, bottom: y, right: x)
  }
  @objc func fitOrFill(_ tap: UITapGestureRecognizer) {
    if zoomScale > 1.01 {
      setZoomScale(1, animated: true)
      return
    }
    let p = tap.location(in: picture)
    let fill = max(bounds.width / picture.bounds.width, bounds.height / picture.bounds.height)
    let scale = min(maximumZoomScale, fill < 1.05 ? 2 : fill)
    let w = bounds.width / scale
    let h = bounds.height / scale
    zoom(to: CGRect(x: p.x - w / 2, y: p.y - h / 2, width: w, height: h), animated: true)
  }
}
