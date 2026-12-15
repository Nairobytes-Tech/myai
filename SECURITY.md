# Security policy

Use the latest build from main. The first menu release with local phone verification is 0.5.0. Earlier versions treat a scanned QR as authority to view the Mac and should be retired.

## Report privately

Use [Report a vulnerability](https://github.com/akhchandan/Pocketdive/security/advisories/new) if available. Otherwise contact the [repository owner](https://github.com/akhchandan) privately and request a reporting channel. Never post working invitations, proof tokens, recordings, personal information or screenshots of live devices in issues or public pull requests.

Include the affected version or commit, OS, browser, connection mode, impact and a minimal reproduction with synthetic media. If you suspect unwanted pairing, end the session on the Mac immediately and check Skydive’s microphone and recent actions. For a leaked native invitation, stop private sharing and rotate the native identity as described in [the handoff](HANDOFF.md#connection-and-privacy-boundaries).

## Invariants for changes

- The QR starts a handshake. New browser sessions require a one-use check performed at the computer. No local approval may come from a peer message. Keep all media and reconnect credentials behind this check.
- Keep one active peer per helper. Only reconnect an approved session with a fresh, authenticated request. Reject replay and cross-session or wrong-purpose ciphertext. Reconnection must leave phone capture off.
- Never forward touch, keyboard, clipboard or arbitrary UI operations to the Mac. Voice is powerful and optional. Keep the voice bridge loopback-only, origin restricted, mutually authenticated and locally approved.
- Preserve certificate pinning and the bearer check for the optional native viewer. Never expose its port to the internet.
- Never log room secrets, URLs with fragments, codes, authorization headers or media. Keep credentials out of the repository, browser bundle and public CI.
- A compromised endpoint, same-origin script or hosting deployment can defeat browser-side protection. Do not add analytics or third-party scripts to the pairing surface. Keep the browser deployment and release signing identities tightly controlled.

Read [privacy and retention](PRIVACY.md) and the [connection design](ARCHITECTURE.md). An independent security audit remains a separate release consideration.
