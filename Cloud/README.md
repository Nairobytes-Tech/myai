# Optional personal Cloudflare relay

Leave RELAY_BRIDGE_HOST unset for a LAN-only build. Use a separate personal Cloudflare login with one account, your own Apple signing team and a private workers.dev subdomain. Never use a company profile. Building the apps does not deploy anything.

## Set up once

Use Node 22.12+ with npm and run from the repository root. Skip profile creation if already authenticated. Check the email and account against the personal dashboard before continuing.

```sh
(cd Cloud && npm ci)
Cloud/node_modules/.bin/cf auth create relay-personal
Cloud/node_modules/.bin/cf auth activate relay-personal Cloud
Cloud/node_modules/.bin/cf auth whoami --profile relay-personal
```

## Enroll and deploy

Build the current Mac app using the handoff guide and pair locally first. Run the installed helper under the sharing user's login. Replace both placeholders with the expected personal values in your shell. Keep them out of source control.

```sh
export RELAY_ACCOUNT_ID='personal-account-id'
export RELAY_PERSONAL_EMAIL='personal-login-email'
mkdir -p .build
(umask 077; /Applications/Relay.app/Contents/Helpers/relay-host -enroll > .build/mac.enrollment.json)
bash Cloud/deploy.sh "$PWD/.build/mac.enrollment.json"
```

The script checks the profile, performs a dry run and deploys relay-bridge with an ACCESS secret. Register a personal workers.dev subdomain if prompted. Use a dedicated account where this Worker name is unused on first deploy. Usage may count toward Workers and Durable Objects limits or charges.

Each deployment **replaces the complete enrollment list**. Pass absolute paths for all desired computers together. Enrollment files contain hashed role verifiers. Keep these private. After a pairing reset, regenerate the file and redeploy. To revoke a phone, reset the host pairing too. Removing cloud access alone leaves LAN pairing valid.

## Connect

- Rebuild the Mac with `RELAY_BRIDGE_HOST=relay-bridge.YOUR-SUBDOMAIN.workers.dev bash setup-mac.sh` using the actual lowercase hostname printed by deployment, without a scheme or path. Keep your signing identity consistent. Install the result and enable Sharing and Remote access. Remote access defaults on for configured builds. Turning it off restarts sharing locally.
- In the Relay iOS target's Build Settings add a user-defined setting `RELAY_BRIDGE_HOST` with the same hostname for the configuration you run. Keep the personal setting out of commits. Alternatively pass it on the xcodebuild command line. Existing pairings work. Pair each computer separately.
- For the Windows helper use `-enroll` under the same Windows login, save stdout as UTF-8 without BOM, include that file in the deployment, and add `-bridge wss://relay-bridge.YOUR-SUBDOMAIN.workers.dev` to the normal host command.

## Route and verification

The phone tries pinned TLS to the saved private address first. If the first frame takes over about 2.25 seconds or the connection fails, it tries the Worker. Switching between Wi-Fi and cellular starts a fresh local attempt and mutes the mic. Update the pairing after LAN address changes. Check the Mac session label on home Wi-Fi and again with phone Wi-Fi off. Confirm that closing the viewer stops speech and restores input. Never port-forward the host.

The host keeps an outbound WebSocket open while remote access is enabled. LAN sessions send no media through it. Off LAN, encrypted media travels through the Worker until the direct channel takes over, or for the session if ICE fails. The Worker authenticates role-specific HMAC credentials against SHA-256 verifiers and joins sockets in a Durable Object. The endpoints exchange fresh random values and derive directional AES-GCM keys using HKDF and the pairing secret. Cloudflare sees connection metadata, message timing and sizes. Neither the pairing secret nor plaintext desktop or microphone data is sent to the Worker. Recorded traffic is not protected against later compromise of the pairing secret.
## Native WebRTC in 0.6

No Worker changes, TURN service or new enrollment are needed. The first authenticated frame request advertises `rtc: true`. The host sends an SDP offer and the phone returns an answer over the same protected socket. The LAN path uses host candidates only. Remote setup also uses stun.cloudflare.com on port 3478 for public address discovery. The peers learn each other’s candidate addresses. Signaling includes the DTLS fingerprints. Never log these messages.

Both endpoints negotiate ordered WebRTC data channel 0. After it opens, the phone substitutes `rtc-switch` for its next frame request. The host acknowledges with `rtc-active` over the socket before sending that frame on the data channel. Packets contain a text or binary type byte followed by the existing Relay payload. Each chunk has a final flag byte and at most 12 KiB of packet data. This preserves codec state, frame pacing and mute ordering. This transport uses SCTP with DTLS. It does not use RTP tracks or WebRTC video bitrate control.

If the offer goes unanswered or ICE fails, streaming continues over WebSockets. After a switch, the original socket stays open for session lifetime and disconnect detection. If either connection breaks, the viewer mutes and reconnects over WebSockets with direct negotiation disabled until a new session or network change. A brief interruption is expected. A server-side outage can still interrupt an active remote session.

## Remote media in 0.5 and later

The first encrypted frame request includes `"text":"h264-opus-v1"`. A compatible host answers with a binary `RAV1` prefix, then SPS and PPS each prefixed by a big-endian 16-bit length, then one H.264 AVCC access unit with four-byte NAL lengths. This response selects mono Opus at 24 kHz, targeting 32 kbps in 20 ms packets for microphone data. Each unmute starts a new encoder and resets the decoder. The virtual cable continues receiving PCM. A JPEG first response retains the previous 8 fps JPEG and PCM protocol. Updating only one endpoint is safe. No Worker deployment or pairing change is required.

The Mac targets 2 Mbps while moving. Changed images are sent at up to 15 fps, limited by capture time and round-trip latency. The host samples at 8 Hz after 350 ms without changes and 4 Hz after one second. It skips identical images and answers an outstanding request with encrypted `idle` after about three seconds. Any pixel change including cursor movement resumes fast sampling. The new codecs lower byte usage. Message counts depend on motion and mic use, and sustained motion can use more Cloudflare requests than the old 8 fps limit.

Run the host tests in HANDOFF.md first. TestDeployedBridge requires a separate synthetic enrollment, BRIDGE_TEST_URL and BRIDGE_TEST_TOKEN_FILE. Use an isolated test deployment with no active host. Never pass a live pairing token to fixtures or replace a live access list for testing.
