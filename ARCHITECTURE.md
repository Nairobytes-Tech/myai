# Pocketdive and the original Relay

## Why did the original need Wi-Fi?

The original iPhone client dials the private IPv4 address encoded in its R1 invitation. The Mac menu app starts a Go process listening for a pinned TLS WebSocket on TCP 49721. No public service finds the Mac or relays traffic. A phone on the same trusted network can typically route to that address. A VPN can work from elsewhere if it provides that route. Guest Wi-Fi with device isolation may fail even when both devices are on the same SSID.

Neither opening the GitHub project on Vercel nor pointing Safari at that port provides a route. The original endpoint rejects web origins, requires a bearer header and uses an app-pinned certificate. Keeping that endpoint private preserves those protections. Do not port-forward it.

## What changed?

| Area | Original Relay on main | Pocketdive browser path |
| --- | --- | --- |
| Phone | Signed native iOS app with saved hosts | Safari, QR scan, no iPhone installation |
| Mac | Native menu app and Go LAN listener | Open Mac tab for WebRTC. The optional Mac app handles voice locally. |
| Pairing | Reusable R1 identity, certificate pin, Keychain | Five-minute link, encrypted signaling, six-digit DTLS fingerprint comparison and manual Mac approval |
| Connectivity | Directly reachable private IPv4 | WebRTC with ICE and STUN, optional short-lived TURN credentials |
| Viewing | Primary display, sequential JPEGs, 15 fps cap | Multiple simultaneous display, window or tab tracks, individually selected by the Mac user |
| Camera | Phone scans native QR codes | Opt-in front or rear video on Mac, flip, floating video and fullscreen |
| Microphone | Raw mono PCM over pinned WebSocket | WebRTC audio to Mac tab, then 24 kHz PCM through the approved local bridge or manual BlackHole output |
| Input | Native viewer was touch-safe. Standalone hosts still accepted old input messages. | Voice directs Skydive. Tap, pinch, double-tap, drag and zoom stay local. Legacy control handlers have also been removed from standalone hosts. |
| Ending | Stop private sharing or close native viewer | Close either browser session to stop tracks. Disconnect voice separately from either Mac UI. |

Pocketdive keeps the original native pairing format, app identifiers and Keychain services. The SwiftUI menu offers **iPhone app** for that path. The menu can own only one helper at a time. A private-sharing host and a browser voice host are mutually exclusive. A browser tab can approve one phone for its own session. Separate browser tabs are independent. The former Pocketdive Control prototype, remote typing, mouse, trackpad and general shortcut dispatch are excluded.

## What has to keep running?

- **Vercel** serves the website and short-lived pairing messages. The QR secret stays in the URL fragment and is removed from browser history on load. AES-GCM protects the messages. The cache holds encrypted session descriptions, random identifiers, expiry and a hashed owner token. The host requests deletion when pairing finishes. Cache eviction can require a fresh scan.
- **The Mac browser tab** supplies the chosen screens and displays phone video. A browser prompt is required for every new display, window or tab. Skydive can use the visible image if it has screen access. The tab does not install a virtual camera.
- **The iPhone browser tab** sends microphone and camera tracks only when enabled. Backgrounding the page stops local capture. Plan to pair with the Mac present. There is no unattended wake, saved browser login or guaranteed handoff from Wi-Fi to cellular.
- **The Mac menu app** is optional for viewing and camera. For automatic voice, the Mac tab opens a dedicated app URL with an ephemeral secret. A short-lived Go helper binds only to 127.0.0.1 on TCP 49877. The browser and helper prove knowledge of the secret using distinct HMAC roles and the pairing digits. The app requires separate local approval. Only 20 ms mono audio frames, mute and heartbeat messages are accepted. No R1 credential, screen stream, phone keypress or mouse input crosses that socket.
- **BlackHole 2ch** feeds Skydive on the Mac. With the Talk settings enabled, the app switches the default microphone, requests Listening and tries to restore the prior input on mute, disconnect, lock or sleep. The bridge expires after two hours and fails closed on stalled traffic. Accessibility controls rely on English Skydive button labels. Always check mute and restoration. Other apps using the default mic could hear the phone. There is no return audio from the Mac.

## Off-network use

The Mac and phone can use separate networks when ICE finds a usable path. STUN helps identify candidates. A [TURN server](https://webrtc.org/getting-started/turn-server) forwards encrypted traffic when a direct connection fails. TURN does not remove the need for an awake Mac or pairing approval. The Mac tab reports **Direct** or **Via TURN** when browser statistics are available.

The beta has direct connectivity and a tested, local relay path. Hosted TURN requires [Cloudflare credentials](https://developers.cloudflare.com/realtime/turn/generate-credentials/). See [deployment notes](Web/README.md) for configuration and usage controls. Do not promise arbitrary cellular or corporate-network access until the hosted service and physical devices have been verified.

## Verification boundaries

The development checks cover a real browser QR exchange, refusal and replay, multiple generated screens, a sample Chrome tab, WebKit in an iPhone-sized viewport, generated microphone and camera streams, a forced local TURN path and a synthetic Mac voice receiver. The unsigned iOS build checks compilation. The Windows check is a cross-compile. The Apple silicon Mac app has a local ad hoc signature. Physical iPhone speech, Skydive listening, actual microphone restoration, multiple physical monitors, carrier routing and public Mac notarization remain separate checks.
