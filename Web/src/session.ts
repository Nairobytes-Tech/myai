import { Pocket, type ListeningState } from "./pocket"
import { Invite } from "./pair"
import { VoiceBridge, type VoiceStatus } from "./voice"

type Phase = "starting" | "waiting" | "reconnecting" | "connecting" | "check" | "live" | "ended"
export type Screen = { mid: string; label: string; track?: MediaStreamTrack }
export type State = {
  phase: Phase
  phone: boolean
  code: string
  qr: string
  url: string
  expires: number
  message: string
  alert: string
  screen: Screen[]
  camera?: MediaStreamTrack
  microphone?: MediaStreamTrack
  busy: string
  route: string
  listening: ListeningState
  voice: VoiceStatus
}
type Item = Omit<Screen, "track">
const init = (phone: boolean): State => ({
  phase: "starting",
  phone,
  code: "",
  qr: "",
  url: "",
  expires: 0,
  message: "",
  alert: "",
  screen: [],
  busy: "",
  voice: "off",
  listening: "off",
  route: "",
})
export const stopped = (track?: MediaStreamTrack) => track?.stop()
export class Session {
  private invite = new Invite()
  private pc!: RTCPeerConnection
  private channel?: RTCDataChannel
  private bridge?: VoiceBridge
  private mediaVersion = 0
  private expiry?: number
  private wait?: number
  private grace?: number
  private listeners = new Set<() => void>()
  private senders: { camera?: RTCRtpSender; microphone?: RTCRtpSender } = {}
  private camFacing = "environment"
  private audio = new Audio()
  // Chromium can leave WebRTC playout idle for a Web Audio source alone.
  // This element drives decoding for the meter/worklet. It is always muted.
  private decode = new Audio()
  private closed = false
  private negotiating = false
  private count = 0
  private activate?: WakeLockSentinel
  state: State
  pocket?: Pocket
  constructor(
    readonly phone: boolean,
    native = false,
  ) {
    if (native && phone) this.pocket = this.receiver()
    this.state = init(phone)
    document.addEventListener("visibilitychange", this.keepAwake)
    window.addEventListener("pagehide", this.exit)
  }
  // The live connection supplies the next secret. Never write it to a URL,
  // local storage or history. Closing this page ends the grant.
  private resumeKey = ""
  private receiver() {
    return new Pocket(
      (count, voice, resume) => {
        if (this.closed) return
        clearTimeout(this.wait)
        this.invite.dispose()
        this.resumeKey = resume && /^[a-zA-Z0-9_-]{43}$/.test(resume) ? resume : ""
        this.patch({
          route: voice ? "Voice ready" : "",
          screen: Array.from({ length: count }, (_, i) => ({ mid: String(i), label: "Screen " + (i + 1) })),
        })
        this.live()
      },
      this.warn,
      () => this.end("Your Mac ended the session."),
      this.interrupted,
      () => {
        this.pocket?.stopMic(true)
        stopped(this.state.microphone)
        this.patch({ microphone: undefined, alert: "Your microphone paused. Tap Unmute to resume." })
      },
      (listening) => this.patch({ listening }),
    )
  }
  private interrupted = () => {
    if (this.closed || this.state.phase === "reconnecting") return
    if (!this.pocket || !this.resumeKey || this.state.phase !== "live") {
      this.end("Connection lost. Scan a new code.")
      return
    }
    const key = this.resumeKey
    this.resumeKey = ""
    ++this.mediaVersion
    clearTimeout(this.grace)
    this.pc.onconnectionstatechange = null
    this.pocket.close(false)
    stopped(this.state.microphone)
    stopped(this.state.camera)
    this.pc.close()
    this.patch({ ...init(true), microphone: undefined, camera: undefined, phase: "reconnecting" })
    this.pocket = this.receiver()
    this.invite = new Invite(true)
    void this.start(key)
  }
  subscribe = (cb: () => void) => {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }
  get = () => this.state
  private keepAwake = async () => {
    if (document.hidden && this.phone) {
      ++this.mediaVersion
      this.pocket?.stopMic(!!this.state.microphone)
      this.pocket?.stopCamera()
      // iOS may suspend background tabs. Stop local capture before suspension.
      for (const kind of ["microphone", "camera"] as const) {
        stopped(this.state[kind])
        void this.senders[kind]?.replaceTrack(null).catch(() => {})
      }
      this.patch({ microphone: undefined, camera: undefined })
      this.announce()
    }
    if (!document.hidden && this.state.phase === "live" && (!this.activate || this.activate.released)) {
      try {
        const lock = await navigator.wakeLock?.request("screen")
        if (this.closed) void lock?.release()
        else this.activate = lock
      } catch {
        /* Low power mode can disable wake locks. */
      }
    }
  }
  private patch(p: Partial<State>) {
    if (this.closed) return
    this.state = { ...this.state, ...p }
    this.listeners.forEach((cb) => cb())
  }
  warn = (alert: string) => this.patch({ alert })
  private exit = () => this.end()
  end = (message = "Session ended. Both devices have disconnected.") => {
    if (this.closed) return
    ++this.mediaVersion
    this.resumeKey = ""
    this.pocket?.close()
    this.send({ type: "bye" })
    this.bridge?.close()
    this.invite.dispose()
    clearTimeout(this.expiry)
    clearTimeout(this.wait)
    clearTimeout(this.grace)
    window.removeEventListener("pagehide", this.exit)
    document.removeEventListener("visibilitychange", this.keepAwake)
    void this.activate?.release()
    this.state.screen.forEach((s) => stopped(s.track))
    stopped(this.state.microphone)
    stopped(this.state.camera)
    this.audio.pause()
    this.audio.srcObject = null
    this.decode.pause()
    this.decode.srcObject = null
    this.channel?.close()
    if (this.pc) {
      const pc = this.pc
      pc.onconnectionstatechange = null
      // Give the ordered channel a moment to deliver an intentional Close.
      if (this.pocket && this.state.phase === "live") window.setTimeout(() => pc.close(), 1200)
      else pc.close()
    }
    this.patch({ ...init(this.phone), microphone: undefined, camera: undefined, phase: "ended", message })
    this.closed = true
  }
  private connecting = () => {
    if (this.closed) return
    const recovering = this.state.phase === "reconnecting"
    if (!recovering) this.patch({ phase: "connecting", qr: "", url: "" })
    this.wait = window.setTimeout(
      () =>
        this.end(
          recovering
            ? "Your Mac didn’t reconnect in time. Scan a new code to start again."
            : "Couldn’t reach the other device. Check your connection and scan a fresh code.",
        ),
      recovering ? 120000 : 35000,
    )
  }
  async start(secret?: string) {
    try {
      this.expiry = window.setTimeout(
        () => this.end("This pairing code expired. Start again on your Mac."),
        300000,
      )
      if (typeof RTCPeerConnection === "undefined") {
        throw Error(
          "This browser can’t connect to your Mac. Scan the code again and open the link in your phone’s main browser.",
        )
      }
      const pc = (this.pc = new RTCPeerConnection({
        iceServers: [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }],
        bundlePolicy: "max-bundle",
      }))
      pc.onconnectionstatechange = () => {
        if (this.closed || pc !== this.pc) return
        clearTimeout(this.grace)
        if (
          this.pocket &&
          this.state.phase === "live" &&
          ["disconnected", "failed", "closed"].includes(pc.connectionState)
        ) {
          this.interrupted()
          return
        }
        if (pc.connectionState === "failed" || pc.connectionState === "closed")
          this.end("Connection lost. Reconnect with a fresh code.")
        if (pc.connectionState === "disconnected")
          this.grace = window.setTimeout(() => this.end("Connection lost. Scan a new code."), 10000)
      }
      let code: string
      if (this.phone) {
        this.connecting()
        if (this.pocket) {
          const direct = this.pocket
          pc.ondatachannel = (e) => direct.bind(e.channel)
          await this.invite.join(secret || "", pc, () => {})
          direct.connected()
          return
        }
        pc.ondatachannel = (e) => this.bind(e.channel)
        code = await this.invite.join(secret || "", pc, () => {
          const [mic, cam] = pc.getTransceivers()
          mic.direction = "sendonly"
          cam.direction = "sendonly"
          this.senders = { camera: cam.sender, microphone: mic.sender }
        })
      } else {
        pc.addTransceiver("audio", { direction: "recvonly" })
        pc.addTransceiver("video", { direction: "recvonly" })
        pc.addTransceiver("video", { direction: "sendonly" })
        this.bind(pc.createDataChannel("pocketdive"))
        const { qr, url } = await this.invite.open()
        this.patch({ qr, url, expires: this.invite.expires, phase: "waiting" })
        code = await this.invite.host(pc, this.connecting)
      }
      if (this.closed) return
      this.patch({ code })
      this.ready()
    } catch (e) {
      this.end(
        e instanceof Error && e.name === "Error"
          ? e.message
          : "Check your connection, then scan a new code on your Mac.",
      )
    }
  }
  private ready = () => {
    if (this.state.phase !== "connecting" || !this.state.code || this.channel?.readyState !== "open") return
    clearTimeout(this.wait)
    this.invite.dispose()
    this.patch({ phase: "check" })
  }
  private bind(c: RTCDataChannel) {
    if (this.closed || this.channel || c.label !== "pocketdive") {
      c.close()
      return
    }
    this.channel = c
    c.onopen = this.ready
    if (c.readyState === "open") this.ready()
    c.onclose = () => this.end("The other device disconnected.")
    c.onerror = () => this.end("The connection was interrupted.")
    c.onmessage = (e) => {
      if (typeof e.data !== "string" || e.data.length > 128000) return
      void this.receive(e.data).catch(() => this.end("The other device sent an invalid message."))
    }
  }
  private send(obj: object) {
    const c = this.channel
    if (c?.readyState === "open" && c.bufferedAmount < 262144) {
      try {
        c.send(JSON.stringify(obj))
      } catch {
        /* onclose handles shutdown */
      }
    }
  }
  private live() {
    clearTimeout(this.expiry)
    this.patch({ phase: "live" })
    void this.keepAwake()
  }
  approve = () => {
    if (this.phone || this.state.phase !== "check") return
    this.live()
    this.send({ type: "approved" })
  }
  private async receive(raw: string) {
    const msg = JSON.parse(raw)
    if (msg.type === "bye") {
      this.end("The other device ended the session.")
      return
    }
    if (this.phone && this.state.phase === "check" && msg.type === "approved") {
      this.live()
      return
    }
    if (this.state.phase !== "live") return
    const pc = this.pc
    if (this.phone) {
      if (msg.type === "screens") {
        const screen = (msg.items as Item[]).map((item) => {
          const track = pc.getTransceivers().find((t) => t.mid === item.mid)?.receiver.track
          if (!track) throw Error()
          return { ...item, track }
        })
        this.patch({ screen })
      } else if (msg.type === "add" && msg.offer.type === "offer") {
        await pc.setRemoteDescription(msg.offer)
        await pc.setLocalDescription(await pc.createAnswer())
        this.send({ type: "answer", answer: pc.localDescription })
      } else if (msg.type === "route") {
        this.patch({ route: String(msg.route).slice(0, 80) })
      }
      return
    }
    if (msg.type === "feed") {
      const [mic, cam] = pc.getTransceivers()
      const camera = msg.camera ? cam.receiver.track : undefined
      const microphone = msg.microphone ? mic.receiver.track : undefined
      const changed = microphone !== this.state.microphone
      this.patch({ camera, microphone })
      if (changed) {
        this.decode.muted = true
        this.decode.srcObject = microphone ? new MediaStream([microphone]) : null
        if (microphone) void this.decode.play().catch(() => {})
        if (this.state.voice === "ready") this.bridge?.feed(microphone)
        else if (!microphone) this.audio.pause()
        else if (this.state.route) await this.playAudio()
      }
    } else if (msg.type === "answer" && this.negotiating && msg.answer.type === "answer") {
      await pc.setRemoteDescription(msg.answer)
      this.negotiating = false
      this.patch({ busy: "" })
      this.publishScreens()
    }
  }
  private publishScreens() {
    const items = this.state.screen.map(({ label, mid }) => ({ label, mid }))
    this.send({ type: "screens", items })
  }
  private track(m: MediaStreamTrack) {
    return this.pc.getTransceivers().find((t) => t.sender.track === m)
  }
  share = async () => {
    if (this.phone || this.state.phase !== "live" || this.state.busy) return
    this.patch({ busy: "share", alert: "" })
    let track: MediaStreamTrack | undefined
    try {
      if (!navigator.mediaDevices?.getDisplayMedia)
        throw Error("Open this page in a desktop browser that supports sharing your screen.")
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 24, max: 30 }, width: { ideal: 1920 } },
        audio: false,
      })
      track = stream.getVideoTracks()[0]
      if (this.closed) {
        track.stop()
        return
      }
      track.contentHint = "detail"
      const nt = this.pc
        .getTransceivers()
        .slice(2)
        .find((t) => !t.sender.track)
      const trans = nt || this.pc.addTransceiver(track, { direction: "sendonly" })
      if (nt) await trans.sender.replaceTrack(track)
      else {
        this.negotiating = true
        await this.pc.setLocalDescription(await this.pc.createOffer())
      }
      const mid = trans.mid!
      const surface = track.getSettings().displaySurface
      const name = surface === "browser" ? "Tab" : surface === "window" ? "Window" : "Screen"
      const label = name + " " + ++this.count
      track.onended = () => this.unshare(mid)
      this.patch({ screen: [...this.state.screen, { mid, label, track }] })
      if (!nt) this.send({ type: "add", offer: this.pc.localDescription })
      else this.publishScreens()
    } catch (e) {
      stopped(track)
      if (this.negotiating) {
        this.end("Couldn’t add this screen. Pair again to try another.")
        return
      }
      if (e instanceof Error && e.name === "Error") this.warn(e.message)
      else
        this.warn(
          "Screen sharing was canceled or blocked. Check Screen Recording access on your Mac and try again.",
        )
    } finally {
      if (!this.negotiating) this.patch({ busy: "" })
    }
  }
  unshare = (mid: string) => {
    const item = this.state.screen.find((s) => s.mid === mid)
    if (!item?.track) return
    const t = this.track(item.track)
    item.track.stop()
    void t?.sender.replaceTrack(null)
    this.patch({ screen: this.state.screen.filter((s) => s.mid !== mid) })
    if (!this.negotiating) this.publishScreens()
  }
  private announce() {
    this.send({ type: "feed", camera: !!this.state.camera, microphone: !!this.state.microphone })
  }
  stopListening = () => {
    if (
      this.closed ||
      !this.pocket ||
      this.state.phase !== "live" ||
      this.state.listening === "off" ||
      this.state.listening === "idle" ||
      this.state.listening === "stopping"
    )
      return
    // The browser mic is cut immediately, including when a camera request
    // is pending. This never starts a track and never ends the screen session.
    stopped(this.state.microphone)
    this.patch({ microphone: undefined, alert: "" })
    this.pocket.stopMic(true)
  }
  toggle = async (kind: "camera" | "microphone", flip = false) => {
    if (kind === "microphone" && this.state.listening === "stopping") return
    if (kind === "microphone" && this.state.microphone && this.state.listening !== "off")
      return this.stopListening()
    if (!this.phone || this.state.busy || this.state.phase !== "live") return
    const version = this.mediaVersion
    const sender = this.senders[kind]
    const direct = this.pocket
    if (direct && kind === "microphone" && !this.state.route) {
      this.warn("Finish voice setup in the Pocketdive menu on your Mac, then scan again.")
      return
    }
    const stopNative = () => (kind === "camera" ? direct?.stopCamera() : direct?.stopMic())
    const prev = this.state[kind]
    this.patch({ busy: kind, alert: "" })
    let track: MediaStreamTrack | undefined
    try {
      if (prev) {
        prev.stop()
        stopNative()
        await sender?.replaceTrack(null)
        this.patch({ [kind]: undefined })
        this.announce()
        if (!flip) return
        this.camFacing = this.camFacing === "environment" ? "user" : "environment"
      }
      if (direct && kind === "microphone") await direct.prepareMic()
      if (this.closed || version !== this.mediaVersion) {
        stopNative()
        return
      }
      const stream = await navigator.mediaDevices.getUserMedia(
        kind === "camera"
          ? {
              video: {
                facingMode: { ideal: this.camFacing },
                width: { ideal: 1280 },
                height: { ideal: 720 },
                frameRate: { ideal: 24 },
              },
            }
          : { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } },
      )
      track = stream.getTracks()[0]
      if (this.closed || version !== this.mediaVersion) {
        track.stop()
        return
      }
      if (direct) {
        if (kind === "camera") await direct.startCamera(track)
        else direct.startMic(track)
      } else await sender!.replaceTrack(track)
      if (this.closed || version !== this.mediaVersion) {
        track.stop()
        return
      }
      track.onended = () => {
        if (this.state[kind] === track) {
          if (kind === "microphone" && direct) direct.stopMic(true)
          else stopNative()
          this.patch({ [kind]: undefined })
          this.announce()
        }
      }
      this.patch({ [kind]: track })
      this.announce()
    } catch {
      stopNative()
      stopped(track)
      this.warn("Couldn’t start the " + kind + ". Check browser permissions, then try again.")
    } finally {
      this.patch({ busy: "" })
    }
  }
  private route(route: string) {
    this.patch({ route })
    this.send({ type: "route", route })
  }
  private async playAudio() {
    const track = this.pc.getTransceivers()[0].receiver.track
    if (!this.audio.srcObject) this.audio.srcObject = new MediaStream([track])
    try {
      await this.audio.play()
    } catch {
      if (!this.closed && this.state.microphone) {
        this.warn("Select BlackHole again in the Mac tab to resume phone audio.")
        this.route("")
      }
    }
  }
  private manual = 0
  private clearOutput() {
    ++this.manual
    this.audio.pause()
    this.audio.srcObject = null
    this.route("")
  }
  disconnectVoice = () => {
    this.bridge?.close()
    this.bridge = undefined
    this.patch({ voice: "off" })
    this.clearOutput()
  }
  connectVoice = () => {
    if (this.phone || this.state.phase !== "live") return
    this.disconnectVoice()
    this.warn("")
    const bridge = new VoiceBridge((voice) => {
      if (this.bridge !== bridge || this.closed) return
      const previous = this.state.voice
      this.patch({ voice })
      if (voice === "ready") {
        this.route("Pocketdive · BlackHole 2ch")
        bridge.feed(this.state.microphone)
      } else {
        this.route("")
        if (voice === "audio-error") this.warn("Voice stopped. Check BlackHole 2ch and reconnect Pocketdive.")
        else if (previous === "ready") this.warn("Pocketdive disconnected. Reconnect it to resume voice.")
      }
    })
    this.bridge = bridge
    try {
      bridge.open(this.state.code)
    } catch {
      bridge.close("missing")
    }
  }
  // Browser-only fallback, restricted to a specific virtual device. Never
  // use the default output, which could send the phone to the loudspeakers.
  useBlackHole = async () => {
    if (this.phone || this.state.phase !== "live") return
    this.disconnectVoice()
    this.warn("")
    const version = this.manual
    const current = () => !this.closed && version === this.manual
    const find = async () =>
      (await navigator.mediaDevices.enumerateDevices()).find(
        (d) =>
          d.kind === "audiooutput" &&
          !!d.deviceId &&
          d.deviceId !== "default" &&
          /^BlackHole 2ch(?:$| \()/i.test(d.label),
      )
    try {
      if (!("setSinkId" in this.audio)) throw Error("Use Chrome on your Mac for manual BlackHole routing.")
      let device = await find()
      if (!device && current()) {
        const s = await navigator.mediaDevices.getUserMedia({ audio: true })
        s.getTracks().forEach(stopped)
        device = await find()
      }
      if (!current()) return
      if (!device) throw Error("BlackHole 2ch wasn’t found. Install the driver and restart when ready.")
      await this.audio.setSinkId(device.deviceId)
      if (!current()) return
      this.route("BlackHole 2ch")
      await this.playAudio()
    } catch (e) {
      if (current())
        this.warn(
          e instanceof Error && e.name === "Error"
            ? e.message
            : "Allow Chrome mic access to find BlackHole 2ch.",
        )
    }
  }
}
