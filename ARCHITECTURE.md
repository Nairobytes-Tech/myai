# How Pocketdive connects

## Why the original worked best on the same Wi-Fi

The native iPhone app connects to a private IPv4 address from its saved R1 invitation. The Mac menu app starts a Go helper that listens for a pinned TLS WebSocket on TCP 49721. The phone needs a route to that address. Trusted Wi-Fi often provides one. A VPN can also work, while guest Wi-Fi with client isolation can fail.

The native endpoint rejects browser origins and requires a bearer header and an app-pinned certificate. Keep it private. Do not port-forward the host.

## The default path

1. **Open the menu.** The Mac checks Skydive, microphone setup and macOS permissions. The user can opt into a screen and camera session while voice is unavailable. Swift enumerates the active displays, main display first, and gives the helper that list.
2. **Scan once.** The helper creates a short-lived room and the menu renders the private Safari URL. A one-use 256-bit key stays in the URL fragment. The phone removes it from the address bar. Anyone with the code can join, so the user must keep the menu private. Unused codes rotate after 105 seconds. Closing the menu before connecting terminates the helper.
3. **Negotiate WebRTC.** The helper and phone exchange encrypted descriptions through the Vercel pairing API. The room ID is a SHA-256 digest of the key. AES-GCM binds messages to their slot, and both peers check a random nonce. Vercel serves the web client and temporarily stores ciphertext, an expiry and a hash of a separate owner token. Pairing has a two-minute deadline. The host requests room deletion after exchanging descriptions. Cache entries expire after five minutes. Vercel and other network providers can see connection metadata.
4. **Start viewing.** After WebRTC establishes both data channels and the phone confirms readiness, the Mac removes the QR, closes the menu and authorizes capture through the helper’s private pipe. The main display appears automatically. Switching sends a list index. The helper checks the index against the approved list, then captures that display with ScreenCaptureKit. A new monitor requires a fresh connection.
5. **End the session.** Close on either device, lock the Mac, let the Mac sleep or quit Pocketdive. Closing the parent pipe stops the helper. A microphone gap of over two seconds triggers mute. A control gap of over 20 seconds ends sharing. A session lasts up to two hours. The app attempts to mute Skydive and restore the previous input on disconnect.

## What each path supports

| | Menu QR → Safari | Desktop website → Safari | Private iPhone app |
| --- | --- | --- | --- |
| Mac side | Menu app with bundled helper | Desktop Chrome tab, optional local voice connection | Menu app with private sharing |
| Pairing | Single-use QR and open menu | Five-minute QR, six matching digits and Mac approval | Reusable R1 invitation, certificate pin and device Keychain |
| Network | WebRTC with ICE and STUN | WebRTC with ICE and STUN | Routable private IPv4 |
| Displays | All active at pairing, one streamed at a time | Multiple display, tab or window tracks, each approved in Chrome | Primary display |
| Camera | Floating Mac panel, on demand | Visible Mac video or picture-in-picture | QR scanner only |
| Microphone | Phone audio directly to the helper | Browser audio track to the local voice bridge or manual output | PCM over pinned WebSocket |

The menu runs one helper at a time. The desktop website is an independent fallback in Settings. Its optional voice connection uses a short-lived app URL, a loopback WebSocket on TCP 49877, mutual HMAC proofs and separate Mac approval. The website cannot use the private R1 session socket. The Pocketdive bundle IDs and Keychain services are new. Older native installations may need fresh permissions and pairing.

## Screens, voice and camera

The menu path uses two encrypted WebRTC data channels. The display stream uses JPEG images up to 1280 pixels wide and 15 frames per second. The phone asks for a frame when the prior one decodes. Phone camera images are scaled to 840 pixels on the long side and sent back in chunks. The Mac bounds the frame size and checks the JPEG dimensions before displaying it. The preview must be visible to Skydive. The phone camera and microphone start off and stop when Safari hides the page.

An AudioWorklet sends 20 ms of mono 24 kHz signed 16-bit PCM per message. The Mac routes it to the included BlackHole 2ch virtual microphone. With both Talk settings enabled, Pocketdive switches the default input and tries to operate Skydive’s voice button through Accessibility. Other apps using the Mac input may hear the phone. The automation relies on English button labels and the launcher shortcut. Check Listening, mute and the restored input.

Touch gestures only affect the phone view. All hosts reject or ignore remote keyboard and pointer operations. Skydive can act on voice. Mac audio is not streamed back to the phone.

## Away from home

The Mac stays awake with Pocketdive running. Users never have to run a server or open a Mac tab for the menu path. Vercel handles the initial exchange. The session data flows over WebRTC. STUN helps discover routes that work across networks. When neither endpoint can reach the other directly, a [TURN server](https://webrtc.org/getting-started/turn-server) can forward encrypted packets.

The beta needs [hosted TURN credentials](Web/README.md) for restrictive networks. Pair in person and keep Safari open. Switching from Wi-Fi to cellular during a session can require a fresh scan. Unattended remote wake and automatic network handoff are outside this build.

## Verification boundaries

The tests exercise the real signaling service and encrypted transport with simulated displays, camera and microphone data. Separate browser tests cover a controlled Chrome sample tab, refusal, replay and a local TURN server. The iOS build is unsigned. Windows is cross-compiled only. Verify physical iPhone speech, Skydive Listening, input restoration, multiple physical monitors and carrier access before a public release. The local development package still needs distribution review, Developer ID signing and notarization.
