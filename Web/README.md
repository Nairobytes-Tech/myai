# Pocketdive in Safari

Start in the [Mac menu](../README.md). Open Pocketdive, scan the menu QR with your iPhone camera and open Safari. The link selects the menu connection automatically. The phone shows the main screen first, offers all displays available at pairing and sends voice or camera only when enabled. Hiding Safari stops phone capture. The Mac continues to own the session until disconnect or timeout. Keep the Mac awake. There is no Mac audio return.

## Optional desktop website

For a single window, individual Chrome tabs or a Mac without the app, open [the website](https://getpocketdive.vercel.app/) in Chrome on the Mac. Use the browser QR, check the six digits on both devices and approve on the Mac. Chrome asks the Mac user to pick each display, tab or window separately. This picker applies only to the desktop website. Keep the Mac tab open. The phone can switch tracks, zoom and pan. For camera use, keep its preview visible to Skydive or float it in picture-in-picture.

For voice in the website path, finish setup in the Mac app. Choose **Connect Mac app** in the Mac tab. Allow local network access and the Pocketdive launch. Check the digits again in the Mac app before approving. Unmute on your phone and confirm Listening in Skydive. Mute or disconnect to stop. Check the previous input returns. Other apps using the default Mac microphone can hear you too.

## Develop and verify

Use Node 22.13+ or a newer supported LTS. Run `npm ci`, then `npm run dev -- --host 127.0.0.1`. Vite handles the pairing endpoint locally. Phone capture requires HTTPS outside localhost. Use a real hosted origin for a physical phone. No private IP should be exposed on the internet.

Run the following from this folder. Install Playwright’s Chromium and WebKit builds first if missing. Use unused test ports. The native tests require macOS and Go.

```sh
npm run build
mkdir -p ../.build
(cd ../Host && go build -trimpath -o ../.build/pocketdive-host .)
npm run test:menu
WEBKIT=1 npm run test:menu
SCREEN_ONLY=1 npm run test:menu
npm run test:voice
MEDIA=1 HELPER=1 npm test
MEDIA=mac WEBKIT=1 HELPER=1 npm test
MEDIA=1 DECLINE=1 npm test
TAB=1 MEDIA=mac npm test
```

The menu harness launches a synthetic Go helper, decodes a QR in memory and checks the pixel pattern from two displays, camera flip and hide, audio, mute, disconnect and replay. It expects Vite at http://127.0.0.1:5173. Set PRODUCTION=1 on the menu test to use the production pairing service with synthetic media. WebKit runs in a phone-sized viewport with generated media. Test a physical iPhone separately.

The desktop website harness decodes its QR in memory. It checks pre-approval isolation, displays, camera, local gestures, audio analysis, mute and cleanup. HELPER swaps only the OS launch for an auto-approved synthetic Go process with audio output disabled. TAB captures a dedicated sample tab using Chrome. Run one voice test at a time. The optional POCKET_URL points to the deployed origin, without a trailing slash. Never log a QR or invitation.

## Deploy

The Vercel project root must be **Web**. Deploy only this directory. Keep the native sources, driver, installers, test credentials and signing materials private. The server uses short-lived regional runtime cache entries, so select a single function region. Eviction can require scanning a fresh code. Session content is sent over WebRTC.

STUN runs by default. For restrictive NATs provision a [Cloudflare TURN key](https://developers.cloudflare.com/realtime/turn/generate-credentials/) and set server-side TURN_KEY_ID and TURN_KEY_API_TOKEN in Vercel, then redeploy. Never expose the key in client variables. Check usage limits and add durable throttling before opening paid TURN to the public. The current rate limiter is per function instance. Verify **Via TURN** in the Mac tab with a restrictive network. For an isolated test, supply a loopback TURN server as POCKETDIVE_TEST_TURN=127.0.0.1:PORT and POCKETDIVE_TEST_PASSWORD for user probe to the browser harness only.

Both the menu host and the Mac voice bridge use the exact production origin in Host/webvoice.go. Development localhost is permitted only with the synthetic host. Update that allowlist, the app launch URL and the tests together when changing domains. See [the architecture comparison](../ARCHITECTURE.md).
