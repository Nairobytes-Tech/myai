# Pocketdive

**Skydive in your pocket.** Open the menu on your Mac, scan with your iPhone and see your screens in your phone’s browser. Talk to Skydive or show it what your phone camera sees. Touch gestures stay on your phone.

![Pocketdive sky and parachute](Web/public/sky.webp)

## Set up once

1. On an Apple silicon Mac running macOS 14 or newer, run **Pocketdive-Installer.pkg**. It includes the app and the phone microphone component. You’ll need administrator approval and a restart. This is a private development build. [Build it from source](HANDOFF.md).
2. Open **Pocketdive** from Applications. If prompted, open [Skydive](https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac) in ChatGPT and finish setup.
3. Grant Screen Recording to share your displays. Allow Accessibility so Pocketdive can operate Skydive’s voice button. Reopen Pocketdive if macOS asks. While voice setup is pending, you can choose **Continue with screen and camera** after granting screen access.

## Connect

Click Pocketdive in the Mac menu bar. Scan the QR with your iPhone camera and tap the link. Keep the menu open until the connection starts. **Anyone who scans the code can see your displays.** Closing the menu before pairing cancels that code.

The main display opens automatically. Tap a screen to switch displays. Turn your phone sideways for a wider view with controls on the right. Pinch to zoom, drag to pan or double-tap to fill. For a newly attached display, reconnect. Keep your Mac awake and the browser tab in the foreground.

- **Unmute** lets you talk. Allow the phone microphone and wait for Skydive to say Listening. Other Mac apps using the default microphone may hear your voice too.
- **Camera** opens a floating preview on the Mac. Keep it visible to Skydive. Tap again to hide it.
- **Close** on the phone or **End session** on the Mac stops sharing. Check that Skydive is muted and your original Mac microphone is restored.

The phone never sends clicks or keystrokes. There is no Mac audio return. If a direct connection fails, [enrolled beta Macs](Web/README.md#cloudflare-turn) can use Cloudflare TURN.

## Settings

**Open at login** starts the Mac menu app when you sign in. In **Advanced**, leave both voice switches on for hands-free setup. **Use iPhone as Mac mic** switches the Mac’s input while you talk and switches it back when you mute. **Sync Skydive’s mic** starts and stops listening in Skydive when you unmute and mute on your phone.

## Leave home with an active session

Pair before leaving. Keep the same browser tab open in the foreground and leave your Mac awake, unlocked and physically secure. If the connection drops while switching from Wi-Fi to cellular, Pocketdive pauses sharing and tries to reconnect for up to two minutes. Turn the microphone or camera back on when you’re ready.

The session lasts up to two hours. Locking the Mac, putting it to sleep, closing or reloading the page, or missing the reconnection window requires a new scan at the Mac.

[Connection paths and limits](ARCHITECTURE.md) · [Developer handoff](HANDOFF.md) · [Web development and deployment](Web/README.md)

Pocketdive is an independent beta. Skydive requires a supported Mac and ChatGPT account. No affiliation with OpenAI.
