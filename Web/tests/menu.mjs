import { chromium, webkit } from "playwright"
import { spawn } from "node:child_process"
import { createInterface } from "node:readline"
import { setTimeout as wait } from "node:timers/promises"
import assert from "node:assert/strict"
import { PNG } from "pngjs"
import jsQR from "jsqr"
import QRCode from "qrcode"

const moveToTURN = process.env.HANDOFF === "turn"
const handoff = !!process.env.HANDOFF
const forced = process.env.POCKETDIVE_TEST_TURN_ONLY === "1"
let paths = [],
  invitations = 0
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
  if (line.startsWith("pocket ")) {
    invite = line.slice(7)
    invitations++
  }
  if (/^path (turn|direct)$/.test(line)) {
    paths.push(line.slice(5))
    console.log("Selected", line)
  }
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
  await page.addInitScript(
    (force) => {
      const Peer = window.RTCPeerConnection
      window.RTCPeerConnection = class extends Peer {
        constructor(...args) {
          if (force === true || (force === "second" && window.testPeer))
            args[0] = { ...args[0], iceTransportPolicy: "relay" }
          super(...args)
          window.testPeer = this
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
    },
    moveToTURN ? "second" : forced,
  )
  let misses = 0
  if (process.env.LAG) {
    let firstHello
    await page.route("**/api/pair", async (route) => {
      const body = route.request().postDataJSON()
      if (body.action === "send" && body.slot === "hello" && misses < 3) {
        firstHello ??= body.box
        assert(firstHello === body.box, "A retry must use the same encrypted hello")
        misses++
        await route.fulfill({ status: 410, json: {} })
        return
      }
      await route.continue()
    })
  }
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
  assert.doesNotMatch(await page.locator("body").innerText(), /Via TURN|\bDirect\b|WebRTC|Safari/)
  assert(joined && !audio && !photos)
  if (process.env.LAG) {
    assert.equal(misses, 3)
    assert.equal(invitations, 1)
    console.log("PASS paired after three temporary missing-room responses with one QR")
  }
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
  // Rotate in the same active tab. The screen should fit again and the phone
  // controls must stay reachable even with a short browser viewport.
  const checkControls = async (full = false) => {
    const names = [silent ? "Unmute" : "Mute", "Camera", "Flip camera", "Zoom in"]
    if (full) names.push("Exit full screen")
    else names.push("Help", "Close", "Screen 1", "Screen 2", "Expand screen")
    for (const name of names) {
      const reachable = await button(name).evaluate((el) => {
        const box = el.getBoundingClientRect()
        const target = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
        return (
          box.width > 0 &&
          box.height > 0 &&
          box.left >= 0 &&
          box.top >= 0 &&
          box.right <= innerWidth + 1 &&
          box.bottom <= innerHeight + 1 &&
          el.contains(target)
        )
      })
      assert(reachable, name + " is off screen or blocked at " + JSON.stringify(page.viewportSize()))
    }
  }
  await button("Zoom in").click()
  for (const [width, height] of [
    [852, 393],
    [667, 278],
    [568, 320],
    [932, 430],
  ]) {
    await page.setViewportSize({ width, height })
    await button("Zoom in").waitFor()
    await checkControls()
    const frame = await page.locator(".viewport").boundingBox()
    assert(frame.height >= height - 1 && frame.width >= width * 0.7)
  }
  await button("Screen 2").click()
  await seeDisplay(true)
  await button("Expand screen").click()
  await checkControls(true)
  await page.setViewportSize({ width: 393, height: 852 })
  await checkControls(true)
  await button("Exit full screen").click()
  await checkControls()
  assert.equal(await button("Screen 2").getAttribute("aria-pressed"), "true")
  assert.equal(invitations, 1)
  assert.equal(await button("Camera").getAttribute("aria-pressed"), "true")
  await button("Screen 1").click()
  await seeDisplay(false)
  console.log(
    "PASS portrait, landscape and expanded controls with camera, same connection and selected screen",
  )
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
  if (handoff) {
    if (!silent) {
      await button("Unmute").click()
      await until(() => audio, "audio before handoff")
    }
    const initial = photos
    await button("Camera").click()
    await until(() => photos > initial, "camera before handoff")
    // Remove the existing transport without sending an intentional session end.
    await page.context().setOffline(true)
    await page.evaluate(() => window.testPeer.close())
    await page.getByText("Reconnecting…", { exact: true }).waitFor()
    await wait(1300)
    await page.context().setOffline(false)
    await seeDisplay(false)
    await until(() => !audio, "audio stopped during handoff")
    assert.equal(invitations, 1)
    assert.equal(await page.evaluate(() => location.hash), "")
    assert.equal(await button("Camera").getAttribute("aria-pressed"), "false")
    assert.equal(await button("Unmute").getAttribute("aria-pressed"), "false")
    await button("Screen 2").click()
    await seeDisplay(true)
    if (!silent) {
      peak = 0
      await button("Unmute").click()
      await until(() => audio && peak > 80, "voice after handoff")
      await button("Mute").click()
      await until(() => !audio, "mute after handoff")
    }
    console.log("PASS recovered without a new QR, camera and mic remained off, screen and speech resumed")
  }
  if (moveToTURN) assert.equal(paths[1], "turn")
  if (forced) assert.deepEqual(paths, handoff ? ["turn", "turn"] : ["turn"])
  if (process.env.LAG) {
    // An explicit Close must reach the Mac before either channel is torn down.
    await page.evaluate(() => {
      const send = RTCDataChannel.prototype.send
      RTCDataChannel.prototype.send = function (data) {
        if (data === "bye") {
          setTimeout(() => {
            if (this.readyState === "open") send.call(this, data)
          }, 350)
          return
        }
        return send.call(this, data)
      }
    })
  }
  await button("Close").click()
  await until(() => ended, "session end")
  if (process.env.LAG) console.log("PASS delayed Close ended the Mac session")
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
