# Pocketdive for the browser

Open [Pocketdive](https://getpocketdive.vercel.app/) in Chrome on your Mac. Scan its QR with the iPhone camera, open Safari and compare the six digits before approving on the Mac. Pick each screen, window or tab separately. Keep the Mac awake and both tabs open. The phone can switch screens, expand, pinch, pan and double-tap to fill. These gestures stay local.

The phone camera is opt-in. Keep its video visible on a screen Skydive can see, optionally in picture-in-picture. Camera and mic start off. Switching away from the phone page stops its local capture. **Close** ends the session. There is no Mac audio return channel.

## Voice

1. Build and open the [Mac menu app](../HANDOFF.md). Install BlackHole 2ch from the menu when ready. It may require admin approval and a restart. Leave the speakers alone. Open Skydive in ChatGPT and start muted.
2. In the Mac tab, choose **Connect Mac app**. Allow local network access and the Pocketdive launch. Check the matching digits again in the native dialog before approving.
3. Choose **Unmute** on the phone. With the two Talk options enabled, the menu app selects BlackHole and tries to start Skydive via Accessibility. Verify Listening in Skydive before speaking. **Mute** or disconnect to stop. Confirm Skydive is muted and the original Mac input is restored. Other apps using that input could hear you.
4. Without the Mac app, use **Manual setup** in Chrome. Install BlackHole 2ch, select it as the system input, select it as the browser’s phone audio destination, then start and mute Skydive yourself. Restore the original input afterward. Camera and viewing work without BlackHole.

## Develop and verify

Use Node 22.13+ or a newer supported LTS. Run `npm ci`, then `npm run dev -- --host 127.0.0.1`. Vite handles the pairing endpoint locally. Phone capture requires HTTPS outside localhost. Use a real hosted origin for a physical phone. No private IP should be exposed on the internet.

Run the following from this folder. Install Playwright’s Chromium and WebKit builds first if missing. Use unused test ports. The native tests require macOS and Go.

```sh
npm run build
mkdir -p ../.build
(cd ../Host && go build -trimpath -o ../.build/pocketdive-host .)
npm run test:voice
MEDIA=1 HELPER=1 npm test
MEDIA=mac WEBKIT=1 HELPER=1 npm test
MEDIA=1 DECLINE=1 npm test
TAB=1 MEDIA=mac npm test
```

The browser harness decodes the QR in memory. It checks pre-approval isolation, displays, camera, local gestures, audio analysis, mute and cleanup. HELPER swaps only the OS launch for an auto-approved synthetic Go process with audio output disabled. TAB captures a dedicated sample tab using Chrome. Run one voice test at a time. The optional POCKET_URL points to the deployed origin, without a trailing slash. Never log a QR or invitation.

## Deploy

The Vercel project root must be **Web**. Deploy only this directory. Keep the native sources, driver, installers, test credentials and signing materials private. The server uses short-lived regional runtime cache entries, so select a single function region. Eviction can require scanning a fresh code. Session content is sent over WebRTC.

STUN runs by default. For restrictive NATs provision a [Cloudflare TURN key](https://developers.cloudflare.com/realtime/turn/generate-credentials/) and set server-side TURN_KEY_ID and TURN_KEY_API_TOKEN in Vercel, then redeploy. Never expose the key in client variables. Check usage limits and add durable throttling before opening paid TURN to the public. The current rate limiter is per function instance. Verify **Via TURN** in the Mac tab with a restrictive network. For an isolated test, supply a loopback TURN server as POCKETDIVE_TEST_TURN=127.0.0.1:PORT and POCKETDIVE_TEST_PASSWORD for user probe to the browser harness only.

The Mac bridge accepts only the exact production origin in Host/webvoice.go. Development localhost is permitted only with the synthetic host. Update that allowlist, the app launch URL and tests together when changing domains. See [the architecture comparison](../ARCHITECTURE.md).
