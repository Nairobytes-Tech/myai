import { Invite } from "./pair"
import { VoiceBridge, type VoiceStatus } from "./voice"

type Phase = "starting" | "waiting" | "connecting" | "check" | "live" | "ended"
export type Screen = { mid: string; label: string; track: MediaStreamTrack }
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
  voice: VoiceStatus
  network: string
  delay: number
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
  network: "",
  delay: 0,
  route: "",
})
export const stopped = (track?: MediaStreamTrack) => track?.stop()
export class Session {
  private invite = new Invite()
  private pc!: RTCPeerConnection
  private channel?: RTCDataChannel
  private relay?: VoiceBridge
  private statsTimer?: number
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
  constructor(readonly phone: boolean) {
    this.state = init(phone)
    document.addEventListener("visibilitychange", this.keepAwake)
    window.addEventListener("pagehide", this.exit)
  }
  subscribe = (cb: () => void) => {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }
  get = () => this.state
  private keepAwake = async () => {
    if (document.hidden && this.phone) {
      ++this.mediaVersion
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
    this.send({ type: "bye" })
    this.relay?.close()
    clearInterval(this.statsTimer)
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
    this.pc?.close()
    this.patch({ ...init(this.phone), phase: "ended", message })
    this.closed = true
  }
  private connecting = () => {
    if (this.closed) return
    this.patch({ phase: "connecting", qr: "", url: "" })
    this.wait = window.setTimeout(
      () =>
        this.end(
          "Couldn’t reach the other device. Try the same Wi-Fi network without a VPN, then scan a fresh code.",
        ),
      30000,
    )
  }
  async start(secret?: string) {
    try {
      this.expiry = window.setTimeout(
        () => this.end("This pairing code expired. Start again on your Mac."),
        300000,
      )
      const pc = (this.pc = new RTCPeerConnection({
        iceServers: [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }],
        bundlePolicy: "max-bundle",
      }))
      pc.onconnectionstatechange = () => {
        clearTimeout(this.grace)
        if (pc.connectionState === "failed" || pc.connectionState === "closed")
          this.end("Connection lost. Reconnect with a fresh code.")
        if (pc.connectionState === "disconnected")
          this.grace = window.setTimeout(() => this.end("Connection lost. Scan a new code."), 10000)
      }
      let code: string
      if (this.phone) {
        this.connecting()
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
          : "Pairing failed. Use a fresh code in Safari or Chrome and check your connection.",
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
    void this.stats()
    this.statsTimer = window.setInterval(() => void this.stats(), 4000)
  }
  private async stats() {
    try {
      const stats = await this.pc.getStats()
      const selected = [...stats.values()].find((row) => row.type === "transport")?.selectedCandidatePairId
      const pair = selected
        ? stats.get(selected)
        : [...stats.values()].find(
            (row) => row.type === "candidate-pair" && row.state === "succeeded" && row.nominated,
          )
      if (!pair) return
      const local = stats.get(pair.localCandidateId)
      const remote = stats.get(pair.remoteCandidateId)
      this.patch({
        network: [local, remote].some((r) => r?.candidateType === "relay")
          ? "Via TURN"
          : local && remote
            ? "Direct"
            : "WebRTC",
        delay: Math.round((pair.currentRoundTripTime || 0) * 1000),
      })
    } catch {
      /* Stats availability varies by browser. */
    }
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
        if (this.state.voice === "ready") this.relay?.feed(microphone)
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
        throw Error("Open this page on your Mac in Chrome or Safari to share a screen.")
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
    if (!item) return
    const t = this.track(item.track)
    item.track.stop()
    void t?.sender.replaceTrack(null)
    this.patch({ screen: this.state.screen.filter((s) => s.mid !== mid) })
    if (!this.negotiating) this.publishScreens()
  }
  private announce() {
    this.send({ type: "feed", camera: !!this.state.camera, microphone: !!this.state.microphone })
  }
  toggle = async (kind: "camera" | "microphone", flip = false) => {
    if (!this.phone || this.state.busy || this.state.phase !== "live") return
    const version = this.mediaVersion
    const sender = this.senders[kind]!
    const prev = this.state[kind]
    this.patch({ busy: kind, alert: "" })
    let track: MediaStreamTrack | undefined
    try {
      if (prev) {
        prev.stop()
        await sender.replaceTrack(null)
        this.patch({ [kind]: undefined })
        this.announce()
        if (!flip) return
        this.camFacing = this.camFacing === "environment" ? "user" : "environment"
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
      await sender.replaceTrack(track)
      if (this.closed || version !== this.mediaVersion) {
        track.stop()
        return
      }
      track.onended = () => {
        if (this.state[kind] === track) {
          this.patch({ [kind]: undefined })
          this.announce()
        }
      }
      this.patch({ [kind]: track })
      this.announce()
    } catch {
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
    this.relay?.close()
    this.relay = undefined
    this.patch({ voice: "off" })
    this.clearOutput()
  }
  connectVoice = () => {
    if (this.phone || this.state.phase !== "live") return
    this.disconnectVoice()
    this.warn("")
    const relay = new VoiceBridge((voice) => {
      if (this.relay !== relay || this.closed) return
      const previous = this.state.voice
      this.patch({ voice })
      if (voice === "ready") {
        this.route("Pocketdive · BlackHole 2ch")
        relay.feed(this.state.microphone)
      } else {
        this.route("")
        if (voice === "audio-error") this.warn("Voice stopped. Check BlackHole 2ch and reconnect Pocketdive.")
        else if (previous === "ready") this.warn("Pocketdive disconnected. Reconnect it to resume voice.")
      }
    })
    this.relay = relay
    try {
      relay.open(this.state.code)
    } catch {
      relay.close("missing")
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
