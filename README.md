# Relay 0.6

A view-only iPhone client with microphone forwarding, a macOS menu bar app, and a Go host for macOS and Windows. The Mac app can start and mute Skydive when the phone microphone changes state.

Select a saved computer to connect without a browser or new pairing prompt. The native apps start streaming on a pinned LAN socket or encrypted Cloudflare WebSocket, then switch to a direct WebRTC data channel when possible. LAN sessions keep JPEG and PCM. Remote sessions between updated Apple devices use adaptive H.264 video and Opus speech. Builds default to local connections. See [personal Cloudflare setup](Cloud/README.md) for optional encrypted WebSocket fallback over cellular or another Wi-Fi network.

**Start with [HANDOFF.md](HANDOFF.md)** for installation, signing, verification, and a source map. Run `bash setup-mac.sh` to build the Mac app and installer locally. Open `Relay.xcodeproj` for iPhone development.

![iPhone landscape simulator using a synthetic desktop](Demo.png)
