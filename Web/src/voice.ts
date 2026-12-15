// SPDX-License-Identifier: GPL-3.0-only
import { token } from "./pair"

export type VoiceStatus = "off" | "opening" | "confirm" | "ready" | "missing" | "audio-error"

async function proofs(auth: string, code: string) {
  const raw = Uint8Array.from(auth.match(/../g)!, (byte) => parseInt(byte, 16))
  const key = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  return Promise.all(
    ["browser", "mac"].map(async (role) => {
      const message = new TextEncoder().encode("pocketdive-voice-v1/" + role + "/" + code)
      const signature = await crypto.subtle.sign("HMAC", key, message)
      return btoa(String.fromCharCode(...new Uint8Array(signature)))
    }),
  )
}

// Only the desktop browser owns this socket. The phone never receives the
// local key. No data-channel payload is forwarded to the native application.
export class VoiceBridge {
  private ws?: WebSocket
  private timer?: number
  private retry?: number
  private timeout?: number
  private active = false
  private closed = false
  private ctx?: AudioContext
  private source?: MediaStreamAudioSourceNode
  private processor?: AudioWorkletNode

  constructor(private update: (status: VoiceStatus) => void) {}

  open(code: string) {
    const auth = token()
    const expected = proofs(auth, code)
    this.update("opening")
    const ctx = (this.ctx = new AudioContext())
    const prepared = Promise.all([ctx.resume(), ctx.audioWorklet.addModule("/voice-worklet.js")])
    void prepared.catch(() => this.close("audio-error"))
    location.href = "pocketdive-voice://connect/#" + auth
    this.timeout = window.setTimeout(() => this.close("missing"), 30000)
    const connect = () => {
      if (this.closed) return
      let socket: WebSocket
      try {
        socket = this.ws = new WebSocket("ws://127.0.0.1:49877/voice")
      } catch {
        this.close("missing")
        return
      }
      let accepted = false
      let mac = ""
      socket.onopen = async () => {
        const [proof, appProof] = await expected
        mac = appProof
        if (!this.closed && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ proof, code }))
      }
      socket.onmessage = async ({ data }) => {
        if (this.closed) return
        try {
          const msg = JSON.parse(data)
          if (!mac || msg.proof !== mac) return this.close("missing")
          if (!accepted && msg.stage === "confirm") {
            accepted = true
            clearTimeout(this.timeout)
            this.timeout = window.setTimeout(() => this.close("off"), 65000)
            this.update("confirm")
          } else if (accepted && msg.stage === "ready" && !this.active) {
            await prepared
            if (this.closed) return
            if (ctx.state !== "running") return this.close("audio-error")
            clearTimeout(this.timeout)
            this.active = true
            // Web Audio keeps the tab active while forwarding audio. Also
            // answer idle heartbeats, independently of UI state.
            this.timer = window.setInterval(() => {
              if (socket.readyState === WebSocket.OPEN) socket.send("ping")
            }, 3500)
            this.update("ready")
          } else this.close("audio-error")
        } catch {
          this.close("audio-error")
        }
      }
      socket.onclose = () => {
        if (this.closed) return
        if (accepted) this.close("off")
        else this.retry = window.setTimeout(connect, 800)
      }
    }
    this.retry = window.setTimeout(connect, 500)
  }

  feed(track?: MediaStreamTrack) {
    const ctx = this.ctx
    if (!this.active || !ctx) return
    if (this.processor) {
      this.processor.port.onmessage = null
      this.processor.port.close()
      this.processor.disconnect()
      this.source?.disconnect()
      this.processor = undefined
      this.source = undefined
      if (this.ws?.readyState === WebSocket.OPEN) this.ws.send("mute")
    }
    if (!track) return
    try {
      const node = (this.processor = new AudioWorkletNode(ctx, "pocketdive-voice", {
        channelCount: 1,
        channelCountMode: "explicit",
      }))
      this.source = ctx.createMediaStreamSource(new MediaStream([track]))
      node.port.onmessage = ({ data }) => {
        const ws = this.ws
        if (
          this.active &&
          this.processor === node &&
          ws?.readyState === WebSocket.OPEN &&
          ws.bufferedAmount < 7680
        )
          ws.send(data)
      }
      node.onprocessorerror = () => this.close("audio-error")
      this.source.connect(node).connect(ctx.destination)
    } catch {
      this.close("audio-error")
    }
  }

  close(reason?: VoiceStatus) {
    if (this.closed) return
    this.closed = true
    clearTimeout(this.retry)
    clearTimeout(this.timeout)
    clearInterval(this.timer)
    this.feed()
    this.active = false
    this.ws?.close()
    void this.ctx?.close()
    if (reason) this.update(reason)
  }
}
