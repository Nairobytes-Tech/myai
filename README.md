# Pocketdive

**Skydive in your pocket.** Watch your Mac from iPhone Safari, talk to Skydive and let it see your phone camera. Touch gestures only change your view on the phone.

![Pocketdive sky and parachute](Web/public/sky.webp)

## Start in the browser

1. Go to [getpocketdive.vercel.app](https://getpocketdive.vercel.app/) in Chrome on the Mac. Scan the code with the iPhone camera and open it in Safari. Check the six digits on both screens and approve on the Mac.
2. Choose **Share a screen**. Add each screen, tab or window separately. Keep the Mac awake and both pages open.
3. Tap **Camera** to show the phone’s view on the Mac. Keep the video visible to Skydive or use **Float video**.
4. For voice, [set up the Mac app](HANDOFF.md) and BlackHole 2ch. Choose **Connect Mac app** on the Mac. Check the code again in the native prompt. Tap **Unmute** on the phone and verify that Skydive says Listening. **Mute** stops forwarding audio.
5. Choose **Close** or **End session** to stop sharing. Check that Skydive is muted and the original Mac input has returned.

The native iPhone viewer is optional. It uses the private network path. The Mac app still recognizes existing credentials, and both paths are view and voice only. The Mac app can also automate Skydive’s microphone with Accessibility permission.

[Comparison and networking](ARCHITECTURE.md) · [Mac and iPhone builds](HANDOFF.md) · [Web development, testing and deployment](Web/README.md)

Independent beta. Skydive requires a supported Mac and ChatGPT account. No affiliation with OpenAI.
