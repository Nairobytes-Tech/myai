# Pocketdive 0.4.0 · Developer handoff

Start with the [Mac menu](README.md). The phone browser handles viewing, the camera and the microphone on iPhone. The menu app owns the WebRTC session, display list, floating camera and voice routing. The native iPhone viewer is optional. [Connection paths](ARCHITECTURE.md) explains the differences.

## 1. Get a working tree

Accept the private GitHub invitation and copy the current clone URL from **Code** on GitHub. Clone it into a folder called pocketdive, then branch from main.

```sh
git clone "$REPOSITORY_URL" pocketdive
cd pocketdive
git switch -c feature/my-change
```

Push with `git push -u origin HEAD` and open a pull request against main. The original source snapshot is tagged v0.3.0. If you started from the offline bundle, run `git remote -v`. Use `git remote set-url origin "$REPOSITORY_URL"` to replace the bundle path or `git remote add origin "$REPOSITORY_URL"` to add a missing remote. Fetch origin and integrate origin/main on your feature branch.

The app IDs, Keychain services, signing identifiers and defaults now use Pocketdive. Previous native clients may need new device pairing, login preferences and privacy approvals. Keep the old Keychain entries private. No automatic credential migration runs.

## 2. Build without sharing the Mac

Use Apple silicon, macOS 14 or newer, the macOS Command Line Tools and Go 1.25 or newer. Only native iOS development needs full Xcode. See the [web guide](Web/README.md) for the browser client and menu integration tests. The phone deployment target is iOS 18. For the simulator install an iPhone runtime in Xcode.

```sh
xcrun --sdk macosx --show-sdk-path
go version
bash setup-mac.sh
```

The script checks the Go modules, tests and vets the host, downloads BlackHole 2ch 0.7.1 from Existential Audio over HTTPS, checks its pinned SHA-256 and Apple installer signature, and builds the menu app and installer. Its self-test exercises native pairing and the browser voice bridge using synthetic data on loopback ports 49721 and 49877. It does not install software, grant permissions, or enable desktop sharing. Look for **PASS** and the output folder under `dist/release.*/`. A driver detection result of false is expected before installation.

The default Mac build uses an ad hoc signature. For a consistent development identity across rebuilds, use `POCKETDIVE_SIGNER="Apple Development: …" bash setup-mac.sh` with an exact identity from `security find-identity -v -p codesigning`. The outer package is a local development installer with no Developer ID signature or notarization. Do not disable Gatekeeper. A clean Pocketdive-Mac.zip is also generated in the output folder. If a cloud-synced folder attaches Finder metadata to a loose app, unpack the ZIP directly into Applications and verify its signature there. The original driver installer remains intact inside the app.

If the download is unavailable, set `BLACKHOLE_PKG` to an absolute path to the original [BlackHole 2ch 0.7.1 package](https://existential.audio/downloads/BlackHole2ch-0.7.1.pkg). If the digest changes, check the upstream release and signature before updating both checks. The handoff excludes the vendor binary. Review upstream terms before distributing any generated installer.

**Optional simulator demo** — From the source root run `bash Demo.command`. The script builds the standalone helper on first use and launches a synthetic desktop. Press Return in that terminal to end the demo. Its localhost invitation is temporary. Use it to test layout and gestures without granting desktop permissions. Stop it before running another self-test. After Go changes, rebuild the helper with `(cd Host && go build -trimpath -o ../PocketdiveHost-Mac .)`.

## 3. Run the Mac menu app

1. Quit older copies, save your work and use the single **Pocketdive-Installer.pkg** from the build folder. It installs the app in Applications and includes BlackHole 2ch as the virtual microphone. The installer needs administrator approval and a restart. For development without an audio install, use the app from Pocketdive-Mac.zip and choose **Continue with screen and camera** after granting screen access.
2. Open Pocketdive. The menu checks for the running Skydive process. If it is missing, use **Set up Skydive** and finish in the ChatGPT sidebar. Start with Skydive muted, a physical microphone as the Mac input and your normal speakers as output.
3. Follow the menu to grant Screen Recording and Accessibility. Reopen after any macOS quit prompt. Accessibility grants broad access. The two voice switches under **Settings → Advanced** are on by default. The first makes your phone the Mac input while unmuted. The second syncs Skydive’s microphone. The integration uses English button labels and may press Control–Space to reveal Skydive. Leave **Open at login** off during development.
4. With setup complete, click the menu icon, scan the code with the iPhone camera and tap the link. There is no desktop web step. Verify that the menu closes before capture, the main display appears and every connected display can be viewed. Verify a switch both ways. Test pinch, pan and double-tap without moving the Mac pointer.
5. Check **Camera**, flip, hide, **Unmute**, **Mute** and **Close**. Confirm Listening and input selection on the Mac while speaking. Verify restoration after mute, disconnect, screen lock and sleep. Check Skydive manually if its button cannot be found.
6. For the alternate desktop website or native iPhone client, end the current connection and use **Settings**. Only one helper can run at a time. The [web guide](Web/README.md) explains browser approval. The native viewer uses **Use the private iPhone app** and its Sharing switch.

### Test cellular on an enrolled Mac

Follow [the Cloudflare setup](Web/README.md#cloudflare-turn) once per beta Mac. Scan from Wi-Fi, then switch off Wi-Fi on the phone while keeping the same browser tab active. Keep the Mac physically secure, awake and unlocked. If the connection drops, expect capture to pause, then the screen to return within two minutes. Confirm the same tab still shows both screens and rotates without reconnecting. Check the selected route in the test harness. Confirm that voice and camera remain off after reconnection, enable them again and verify that both work. Close the session and confirm the old QR fails. The two-hour limit covers the entire session.

## 4. Optional native iPhone app

Open `Pocketdive.xcodeproj` in Xcode. Add your Apple Account under Xcode Settings → Apple Accounts. In the Pocketdive target’s Signing & Capabilities panel choose your team, keep automatic signing on and replace the placeholder bundle identifier with a unique identifier you control. Keep that identifier stable for subsequent updates. No original developer profile or signing key is needed.

Pair the iPhone in Xcode Device Hub. On iOS 27 with Xcode 27, try Pair Nearby Device on the same Wi-Fi. A cable also works. Enable Developer Mode, confirm trust on the phone, select the physical phone as the run destination, and press Command-R. If iOS requests developer trust, verify the identity under Settings → General → VPN & Device Management. Personal-team installs may need periodic re-signing.

## 5. Verify the optional native iPhone session

| Check | Expected result |
| --- | --- |
| Pair | In Mac Settings choose Use the private iPhone app, enable Sharing, then choose Pair iPhone app. In Pocketdive on the phone choose Pair a computer → Scan QR code. Check the host name and IP before saving. |
| Connect | Tap the saved Mac. The display rotates 90° inside the portrait app. The Mac panel shows the peer and round-trip delay. |
| View | Single taps do nothing. Pinch up to 6×, drag to pan, double-tap to fill or reset. The Mac cursor must not move in response. |
| Talk | Tap the crossed-out mic. Grant phone microphone access. Verify BlackHole becomes Mac input, the meter moves during speech and Skydive says Listening. Try a harmless command such as “Open Notes.” |
| Mute | Mute on the phone and check Skydive reports muted. Verify the prior physical input returns. Repeat by closing the session while live. Check manually if Skydive's button cannot be located. |
| Shortcut | Control–Option–Space on an external iPhone keyboard toggles Talk in a session. The same shortcut on the Mac toggles Skydive on its current input. It cannot activate the phone microphone. |
| Disconnect | X closes the session. Select another saved computer from the list. Backgrounding the app disconnects. |

### Connection and privacy boundaries

For the optional native iPhone app only, both devices need a direct route to one private IPv4 address on TCP 49721. Prefer the same trusted Wi-Fi for initial setup. An existing VPN may work if the selected address is reachable. The native R1 protocol does not use TURN or NAT traversal. Do not port-forward the host. The Mac prefers en0, then another en interface, then another eligible address. After a network change, toggle Sharing and pair again if the address changed.

The native iPhone app’s R1 QR or text invitation contains a **reusable bearer credential** and certificate pin. Never send one in chat or commit it. The host uses the OS credential store. The iPhone uses its device-only Keychain. Forgetting a host removes the phone’s local copy only. To revoke all invitations, stop sharing, then run the standalone helper locally with `-ip YOUR_PRIVATE_IP -reset -pair` after confirming the reset with the owner. Keep its output private, stop it with Control-C, restart menu sharing and re-pair. One authenticated session is allowed at a time.

The native iPhone app is view-only for touch input. The Mac menu and standalone hosts drop legacy pointer and keyboard requests. Skydive can act on spoken instructions. Other apps using the default microphone can receive the forwarded audio. There is no return audio. This prototype has not had an independent security audit.

## 6. Change the code

| Files | Responsibility |
| --- | --- |
| `Pocketdive.swift`, `Link.swift` | SwiftUI device list, rotated scroll view, local gestures, QR scan, Keychain, pinned WebSocket and microphone conversion. |
| `Pocketdive.xcodeproj`, `Info.plist` | iOS target, signing, camera, microphone and network descriptions. The macOS app builds separately. |
| `Mac/PocketdiveMac.swift`, `Mac/Panel.swift` | SwiftUI menu bar, helper lifetime, QR rendering, status events, login and permissions. |
| `Host/pocket.go`, `Host/pocket_pair.go`, `Web/src/pocket.ts`, `Mac/PhoneCamera.swift` | Menu pairing, WebRTC data channels, display frames, camera preview and microphone. |
| `Mac/Listening.swift`, `Mac/Audio.swift` | Skydive button matching, global shortcut, Core Audio input selection and restoration. |
| `Mac/build.sh`, `setup-mac.sh` | Compile, sign, package the host, and validate BlackHole. The helper exits when the parent pipe closes. |
| `Web/` | Browser UI, encrypted pairing, WebRTC, display selection, microphone and camera. |
| `Host/webvoice.go`, `Mac/VoiceTest.swift` | Loopback authentication, local consent, 24 kHz frames, mute and synthetic verification. |
| `Host/main.go`, `Host/main_test.go` | TLS, shared credential, one peer, message validation, panel filtering, telemetry and synthetic test host. |
| `Host/native_darwin.go`, `Host/host_darwin.m`, `Host/native_windows.go` | OS capture and virtual audio endpoints. |

The native iPhone app opens a pinned TLS WebSocket at `/session`. It sends JSON operations `frame`, `mic` and `mute`. Host-to-phone binary messages are JPEG frames, capped at 15 fps. Phone-to-host binary messages are mono 24 kHz signed 16-bit little-endian PCM. The Mac helper emits status lines over a private pipe. Its ready line contains the invitation. Keep it out of logs. When changing the protocol, check both parsers and the existing tests.

### Regression checks

```sh
(cd Host && go test -race ./... && go vet ./...)
xcodebuild -quiet -project Pocketdive.xcodeproj -scheme Pocketdive -configuration Debug \
  -destination 'generic/platform=iOS' -derivedDataPath "$PWD/.build/ios" \
  CODE_SIGNING_ALLOWED=NO build
bash setup-mac.sh
```

A generic iOS build checks compilation only. Use the simulator for gesture layout, then a real phone for voice and camera. Rebuild the Mac app after any helper change. Keep Pocketdive identifiers stable for subsequent updates. If a shortcut does nothing, check for a global hotkey conflict and verify the current English labels in Listening.swift. If BlackHole is installed but absent from Core Audio, restart first. If the app is installed but unreachable, check the selected address, the Private sharing switch, local network permission, and whether another phone owns the session.

### Windows

On Windows x64 with Go installed, run from the source root in PowerShell.

```powershell
Set-Location Host
go build -trimpath -o ..\PocketdiveHost-Windows.exe .
Set-Location ..
.\PocketdiveHost-Windows.exe
.\PocketdiveHost-Windows.exe -ip YOUR_PRIVATE_IP -pair
```

Replace the placeholder with a listed private address. Windows voice requires VB-CABLE separately with CABLE Output selected as the recording input. This host does not implement the Mac Skydive integration. The Windows target has been cross-compiled only.

## Evidence and limits

The original devices ran the v0.3 iPhone and Mac apps. A silent authenticated test session triggered Skydive Listening and mute and restored the previous input. The Mac helper self-test uses synthetic data. See [browser tests](Web/README.md) and [current limits](ARCHITECTURE.md). Recheck real speech, hardware shortcuts, login launch, permissions, and a fresh driver installation on the target Mac. Do not infer those results from the local build.
