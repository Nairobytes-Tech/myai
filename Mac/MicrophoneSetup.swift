import CryptoKit
import Foundation

// The app never needs admin rights. Only the signed audio component is installed
// system-wide, and only after the local user clicks Agree & Install.
enum MicrophoneSetup {
  enum Result { case installed, cancelled, failed }
  static let driverPath = "/Library/Audio/Plug-Ins/HAL/BlackHole2ch.driver"
  static var installed: Bool { FileManager.default.fileExists(atPath: driverPath) }

  private static let packageHash = "57b540f27a3e29c37e310e01bee0fdfab76733087e47f997ef9dccf851400dcf"
  private static let licenseHash = "d5134ba41d942612bdf5ab79b32b3ddc2458f55e16437390bd81be8f2e0811e0"
  private static let package = Bundle.main.url(forResource: "BlackHole2ch", withExtension: "pkg")
  private static func verified(_ url: URL?, hash: String) -> Data? {
    guard let url, let data = try? Data(contentsOf: url),
      SHA256.hash(data: data).map({ String(format: "%02x", $0) }).joined() == hash
    else { return nil }
    return data
  }

  static let license: String? = {
    let text = Bundle.main.url(forResource: "MicrophoneLicense", withExtension: "txt")
    guard let data = verified(text, hash: licenseHash) else { return nil }
    return String(data: data, encoding: .utf8)
  }()
  static var validBundle: Bool {
    license != nil && verified(package, hash: packageHash) != nil
  }

  // Use a private staging directory and verify the *staged* bytes again before
  // invoking Installer. Never execute code from the user's copy of the app as root.
  static let stage = [
    "set -eu",
    "umask 077",
    "dir=$(/usr/bin/mktemp -d /private/tmp/pocketdive.XXXXXXXX)",
    "pkg=$dir/voice.pkg",
    "trap '/bin/rm -f \"$pkg\"; /bin/rmdir \"$dir\"' EXIT",
    "/bin/cat < \"$1\" > \"$pkg\"",
    "cd \"$dir\"",
    "printf '%s  voice.pkg\\n' '\(packageHash)' | /usr/bin/shasum -a 256 -c - >/dev/null",
    "/usr/sbin/pkgutil --check-signature \"$pkg\" >/dev/null",
  ].joined(separator: "; ")

  // The package path is an argument, never part of the AppleScript source.
  // The system authorization dialog owns all credentials.
  static let authorization: String = {
    let command = stage + "; /usr/sbin/installer -pkg \"$pkg\" -target / >/dev/null"
    let literal = command.replacingOccurrences(of: "\\", with: "\\\\")
      .replacingOccurrences(of: "\"", with: "\\\"")
    return """
    on run argv
      set packagePath to quoted form of (item 1 of argv)
      set commandText to "set -- " & packagePath & "; \(literal)"
      try
        do shell script commandText with administrator privileges with prompt "Pocketdive needs permission to install the phone microphone."
        return "installed"
      on error number -128
        return "cancelled"
      end try
    end run
    """
  }()

  static func install() async -> Result {
    guard !installed, validBundle, let package else { return .failed }
    return await withCheckedContinuation { done in
      let process = Process()
      let output = Pipe()
      process.executableURL = URL(fileURLWithPath: "/usr/bin/osascript")
      process.arguments = ["-e", authorization, package.path]
      process.standardInput = FileHandle.nullDevice
      process.standardOutput = output
      process.standardError = FileHandle.nullDevice
      process.terminationHandler = { task in
        let data = output.fileHandleForReading.readDataToEndOfFile()
        let status = String(decoding: data, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
        switch (task.terminationStatus, status) {
        case (0, "installed"): done.resume(returning: .installed)
        case (0, "cancelled"): done.resume(returning: .cancelled)
        default: done.resume(returning: .failed)
        }
      }
      do { try process.run() }
      catch { done.resume(returning: .failed) }
    }
  }
}
