import { chromium, webkit } from "playwright"
import { spawn } from "node:child_process"
import { createInterface } from "node:readline"
import { setTimeout as wait } from "node:timers/promises"
import assert from "node:assert/strict"
import { PNG } from "pngjs"
import jsQR from "jsqr"
import QRCode from "qrcode"

const local = !process.env.PRODUCTION
const useWebkit = !!process.env.WEBKIT
const silent = !!process.env.SCREEN_ONLY
const args = [
  "-panel",
  "-demo",
  "-pocket",
  ...(silent ? ["-no-voice"] : []),
  ...(local ? ["-local-pair"] : []),
]
const host = spawn(process.env.POCKETDIVE_TEST_HOST || "../.build/pocketdive-host", args)
let invite = "",
  joined = false,
  audio = false,
  peak = 0,
  photos = 0,
  hidden = false,
  ended = false
const events = createInterface({ input: host.stdout })
events.on("line", (line) => {
  if (/^(ice|transport) [a-z]+$/.test(line)) console.log("native", line)
  if (line.startsWith("pocket ")) invite = line.slice(7)
  if (line === "session pocket") {
    joined = true
    host.stdin.write("visible\n")
  }
  if (line === "voice 1") audio = true
  if (line === "voice 0") audio = false
  if (line.startsWith("peak ")) peak = Math.max(peak, Number(line.slice(5)))
  if (line === "photo -") hidden = true
  else if (line.startsWith("photo ") && Buffer.from(line.slice(6), "base64").length > 500) photos++
  if (line === "session -") ended = true
  if (line.startsWith("error ")) console.log("Test host reported", line.slice(6, 20))
})
host.stdin.on("error", () => {})
host.on("error", () => console.error("Build the demo host first"))
const until = async (fn, label) => {
  for (let i = 0; i < 220; i++) {
    if (fn()) return
    await wait(70)
  }
  throw Error("Timeout waiting for " + label)
}
const browser = useWebkit
  ? await webkit.launch()
  : await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] })
const page = await browser.newPage({ viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true })
page.setDefaultTimeout(32000)
const button = (name) => page.getByRole("button", { name, exact: true })
try {
  await until(() => invite, "menu QR")
  const png = PNG.sync.read(await QRCode.toBuffer(invite, { width: 512 }))
  const scan = jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data
  assert(scan && scan === invite)
  if (!useWebkit) await page.context().grantPermissions(["camera", "microphone"])
  if (useWebkit)
    await page.addInitScript(() => {
      Object.getPrototypeOf(navigator.mediaDevices).getUserMedia = async ({ video }) => {
        if (video) {
          const c = document.createElement("canvas")
          c.width = 480
          c.height = 300
          const ctx = c.getContext("2d")
          setInterval(() => {
            ctx.fillStyle = "#1266da"
            ctx.fillRect(0, 0, 480, 300)
            ctx.fillStyle = "white"
            ctx.fillRect((Date.now() / 6) % 440, 130, 30, 30)
          }, 45)
          return c.captureStream(15)
        }
        const a = new AudioContext()
        const oscillator = a.createOscillator()
        const output = a.createMediaStreamDestination()
        oscillator.connect(output)
        oscillator.start()
        await a.resume()
        window.oscillator = oscillator
        return output.stream
      }
    })
  page.on("console", (msg) => {
    if (msg.text().startsWith("transport ")) console.log(msg.text().slice(0, 85))
  })
  await page.addInitScript(() => {
    const Peer = window.RTCPeerConnection
    window.RTCPeerConnection = class extends Peer {
      constructor(...args) {
        super(...args)
        this.addEventListener("iceconnectionstatechange", () =>
          console.log("transport ice", this.iceConnectionState),
        )
        this.addEventListener("connectionstatechange", () =>
          console.log("transport pc", this.connectionState),
        )
        this.addEventListener("icecandidate", (e) =>
          console.log("transport candidate", e.candidate?.type || "complete"),
        )
        this.addEventListener("datachannel", (e) => console.log("transport datachannel", e.channel.label))
      }
    }
  })
  await page.goto(scan)
  // The synthetic desktops have identical dimensions and different white
  // markers. Check the received pixels so a frozen first display cannot pass.
  const seeDisplay = (second) =>
    page.waitForFunction((second) => {
      const image = document.querySelector(".screenVideo img")
      if (!image?.complete || image.naturalWidth !== 800) return false
      const canvas = document.createElement("canvas")
      canvas.width = 2
      canvas.height = 1
      const ctx = canvas.getContext("2d")
      ctx.drawImage(image, 285, 255, 1, 1, 0, 0, 1, 1)
      ctx.drawImage(image, 525, 255, 1, 1, 1, 0, 1, 1)
      const pixels = ctx.getImageData(0, 0, 2, 1).data
      return second ? pixels[4] > 210 && pixels[0] < 60 : pixels[0] > 210 && pixels[4] < 60
    }, second)
  await seeDisplay(false)
  assert(joined && !audio && !photos)
  assert.equal(await page.evaluate(() => location.hash), "")
  console.log("PASS scan to screen without a Mac browser or second prompt", useWebkit ? "WebKit" : "Chromium")
  await button("Screen 2").click()
  await seeDisplay(true)
  await button("Screen 1").click()
  await seeDisplay(false)
  await page.locator(".viewport").tap()
  await button("Zoom in").click()
  await button("Reset zoom").click()
  await button("Unmute").click()
  if (silent) {
    await page.getByText(/Finish voice setup/).waitFor()
    assert(!audio && !peak)
    console.log("PASS screen-only session keeps voice disabled")
  } else await until(() => audio && peak > 80, "non-silent PCM")
  await button("Camera").click()
  await until(() => photos > 1, "phone camera")
  await button("Flip camera").click()
  const count = photos
  await until(() => photos > count + 1, "camera flip")
  hidden = false
  await button("Camera").click()
  await until(() => hidden, "camera off")
  if (!silent) await button("Mute").click()
  await until(() => !audio, "mic off")
  console.log(
    "PASS display selection, zoom, camera frames, flip and hide",
    silent ? "screen only" : "with audio and mute",
  )
  await button("Close").click()
  await until(() => ended, "session end")
  await page.goto(scan)
  await page.getByText("Session closed").waitFor()
  console.log("PASS disconnect and replay rejection")
} catch (e) {
  console.error(
    (await page.locator("h2").allTextContents()).slice(0, 2),
    String(e)
      .split("\n")[0]
      .replace(/#pocket=[^ ]+/g, "[redacted]"),
  )
  process.exitCode = 1
} finally {
  host.kill()
  await browser.close()
}
