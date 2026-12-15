# Pocketdive

**Skydive in your pocket.** Open the menu on your Mac, scan with your iPhone and see your screens in your phone’s browser. Talk to Skydive or show it what your phone camera sees. Touch gestures stay on your phone.

![Pocketdive sky and parachute](Web/public/sky.webp)

## Set up once

Open **Pocketdive.app** on an Apple silicon Mac running macOS 14 or newer. If you have **Pocketdive-Mac.zip**, unzip it and move the app to Applications. This is a [private development build](HANDOFF.md).

- Open [Skydive](https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac) in ChatGPT if prompted. Allow **Screen Recording** to see your displays.
- For voice, choose **Agree & Install** only if prompted. The included microphone needs administrator approval and a restart on first install. **View license** shows the full terms.
- Allow **Accessibility** so Pocketdive can control Skydive’s mic. You can also **Continue without voice** to use just your screens and camera.

## Connect

Click the parachute in the Mac menu bar. Scan the QR with your iPhone camera and tap the link. Keep the menu open until the connection starts. **Anyone who scans the code can see your displays.** Closing the menu before pairing cancels that code.

The main display opens automatically. Tap a screen to switch displays. Turn your phone sideways for a wider view with controls on the right. Pinch to zoom, drag to pan or double-tap to fill. For a newly attached display, reconnect. Keep your Mac awake and unlocked.

- **Unmute** lets you talk. Allow the phone microphone and wait for Skydive to say Listening. Other Mac apps using the default microphone may hear your voice too.
- **Mute** immediately cuts phone audio. With mic sync on, Pocketdive also asks Skydive to mute. **Stop listening** lets you stop both or retry while the phone is muted. Look for **Skydive mic off**. Your screens and camera stay connected.
- If the phone says **Check Skydive**, retry **Stop listening**. If it still cannot confirm, check Skydive’s mic on your Mac. Pocketdive waits for confirmation before restoring the previous Mac input.
- **Camera** opens a floating preview on the Mac. Keep it visible to Skydive. Tap again to hide it.
- **Close** on the phone or **End session** on the Mac stops sharing. Check that Skydive is muted and your original Mac microphone is restored.

The phone never sends clicks or keystrokes. There is no Mac audio return. If a direct connection fails, [enrolled beta Macs](Web/README.md#cloudflare-turn) can use Cloudflare TURN.

## Settings

**Open at login** starts the Mac menu app when you sign in. In **Advanced**, leave both voice switches on for hands-free setup. **Use iPhone as Mac mic** switches the Mac’s input while you talk and switches it back after mute is confirmed. **Sync Skydive’s mic** starts and stops listening in Skydive when you unmute and mute on your phone.

## Leave home with an active session

Pair before leaving. With Mac 0.4.4, an approved session has no fixed time limit. Leave the Mac awake, unlocked and physically secure. Keep the same phone tab. If you switch apps, lock your phone or lose service, return to that tab. Pocketdive reconnects automatically and returns to the selected display when available. You can refresh the phone page if your browser allows tab storage. Turn the mic or camera back on when you’re ready.

Use **Close** on the phone or **End session** on the Mac when finished. The phone keeps a rotating key in this tab so it can recover from a reload. If you lose the tab or clear its data, end the session on your Mac and scan again. Locking the Mac, sleeping it or quitting Pocketdive ends the menu session. For a connection started from the desktop website, keep the original Mac tab open without refreshing it.

[Connection paths and limits](ARCHITECTURE.md) · [Developer handoff](HANDOFF.md) · [Web development and deployment](Web/README.md)

Pocketdive is an independent beta. Skydive requires a supported Mac and ChatGPT account. No affiliation with OpenAI.
