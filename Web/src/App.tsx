import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import {
  RefreshCw,
  LoaderCircle,
  ShieldCheck,
  QrCode,
  X,
  ChevronRight,
  Check,
  ScanLine,
  Camera,
  Smartphone,
  Mic,
  LockKeyhole,
  Copy,
  ArrowUpRight,
  Monitor,
  CircleHelp,
} from "lucide-react"
import { Session, type State } from "./session"
import { Mac, Phone } from "./Live"

const params = new URLSearchParams(location.hash.slice(1))
const native = params.has("pocket")
const secret = params.get("pocket") ?? params.get("join")
if (location.hash) history.replaceState(null, "", location.pathname)
params.delete("join")
params.delete("pocket")
const smallDevice =
  /iPhone|Android|iPod|iPad/.test(navigator.userAgent) ||
  (navigator.maxTouchPoints > 1 && /MacIntel/.test(navigator.platform))

export type Panel = "guide" | "audio" | "privacy"
export type LiveProps = { s: State; link: Session; show: (which: Panel) => void }
export function Brand() {
  return (
    <div className="brand">
      <svg width="38" height="38" viewBox="0 0 48 48" aria-hidden="true">
        <path
          d="M2 24a22 22 0 0 1 44 0l-8-3Q35 7 24 2q8 8 10 20l-10-2-10 2Q16 10 24 2 13 7 10 21Z"
          fill="currentColor"
        />
        <path
          d="m5 26 15 13m-7-14 9 13m21-12L28 39m7-14-9 13"
          stroke="currentColor"
          fill="none"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <rect x="19" y="33" width="10" height="14" rx="3" fill="currentColor" />
      </svg>
      Pocketdive
    </div>
  )
}
const info: Record<Panel, { title: string; icon: typeof Camera }> = {
  guide: { title: "How it works", icon: ScanLine },

  audio: { title: "Talk to Skydive", icon: Mic },
  privacy: { title: "Your connection", icon: ShieldCheck },
}
function Sheet({ panel, show, close }: { panel: Panel; show: (p: Panel) => void; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const Icon = info[panel].icon
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      aria-label={info[panel].title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="inset">
        <div className="row">
          <div className="badge">
            <Icon size={24} />
          </div>
          <button className="icon dim" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        <h2>{info[panel].title}</h2>
        {native && panel === "guide" && (
          <>
            <ol className="steps">
              <li>
                <strong>Look around.</strong> Switch displays at the top. Pinch to zoom, drag to pan or
                double-tap to fill the screen. Gestures stay on your phone.
              </li>
              <li>
                <strong>Tap Unmute to talk.</strong> Wait for Skydive to say Listening. Tap Mute when you’re
                done.
              </li>
              <li>
                <strong>Share your camera.</strong> A floating window appears on your Mac so Skydive can see
                what you see. Tap Camera again to close it.
              </li>
            </ol>
            <p className="tip">
              Switching to cellular? Keep this tab open and your Mac awake and unlocked. Pocketdive can
              reconnect for two minutes. Tap Unmute to talk again.
            </p>
            <button className="listlink" onClick={() => show("privacy")}>
              <ShieldCheck />
              Your connection
              <ChevronRight />
            </button>
          </>
        )}
        {native && panel === "audio" && (
          <>
            <p>
              Tap Unmute and allow microphone access on your phone. Pocketdive routes your voice to Skydive on
              your Mac. Check for Listening before speaking.
            </p>
            <p>
              If voice isn’t ready, finish setup in the Pocketdive menu on your Mac and scan a new code. Open
              Skydive in the ChatGPT sidebar if it isn’t running.
            </p>
            <p className="tip">
              Tap Mute when you’re done. Other Mac apps using the microphone could hear you too.
            </p>
          </>
        )}
        {!native && panel === "guide" && (
          <>
            <ol className="steps">
              <li>
                <strong>Scan the code on your Mac.</strong> Use your phone’s camera and open the link in
                Safari or Chrome. Match the six digits on both devices, then approve on the Mac.
              </li>
              <li>
                <strong>Choose what to share.</strong> Add each display, window or tab separately. Keep the
                Mac awake and both tabs open. You can connect across networks when they allow WebRTC.
              </li>
              <li>
                <strong>Show Skydive what you see.</strong> Turn on your phone camera and keep the video
                visible on the Mac. Use picture-in-picture when you change apps.
              </li>
            </ol>
            <button className="listlink" onClick={() => show("audio")}>
              <Mic />
              Set up voice input
              <ChevronRight />
            </button>
            <button className="listlink" onClick={() => show("privacy")}>
              <LockKeyhole />
              Privacy and permissions
              <ChevronRight />
            </button>
          </>
        )}
        {!native && panel === "audio" && (
          <>
            <p>Install Pocketdive once on your Mac. Your phone only needs Safari.</p>
            <ol className="steps">
              <li>
                Open Pocketdive on the Mac and follow the setup prompts. Open Skydive in ChatGPT and leave it
                muted.
              </li>
              <li>
                For the quickest connection, open the Pocketdive menu bar icon and scan its code. If you
                paired from this browser instead, use the step below.
              </li>
              <li>
                After pairing, click <strong>Connect Mac app</strong> in the Mac tab. Allow the local
                connection and verify the six digits in Pocketdive. Tap <strong>Unmute</strong> on your phone
                and check for Listening in Skydive.
              </li>
            </ol>
            <p>
              Other apps using the Mac input may hear you. Check Skydive’s mic after muting or disconnecting.
            </p>
            <a
              className="minor"
              href="https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac"
              target="_blank"
              rel="noreferrer"
            >
              Read OpenAI’s Skydive guide <ArrowUpRight size={15} />
            </a>
          </>
        )}
        {panel === "privacy" && (
          <>
            <p>
              {native
                ? "Your Mac granted one connection to the phone that scanned its private code. End the session in the Pocketdive menu or tap Close here."
                : "Each browser code expires after five minutes. Compare the numbers on both devices before approving. Keep the code private."}
            </p>
            <p>
              WebRTC encrypts video and audio between your devices. Pocketdive doesn’t record them. Vercel
              temporarily holds encrypted pairing messages. On deployments with TURN, Cloudflare can forward
              encrypted traffic. Hosting and network providers, including Google and Cloudflare STUN servers,
              may see IP addresses.
            </p>
            <p>
              Pinching and dragging only change the view on your phone. Skydive can act on what it hears and
              see what’s on your Mac. Only approve your own phone. End the session to stop sharing and check
              that Skydive is muted.
            </p>
            <small>Pocketdive is an independent tool. It isn’t affiliated with OpenAI.</small>
          </>
        )}
        {panel !== "guide" && (
          <button className="minor" onClick={() => show("guide")}>
            How it works <ChevronRight size={15} />
          </button>
        )}
      </div>
    </dialog>
  )
}
function QR({ s, restart }: { s: State; restart: () => void }) {
  const [now, setNow] = useState(Date.now())
  const [copy, setCopy] = useState("Copy link")
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const left = Math.max(0, Math.ceil((s.expires - now) / 1000))
  return (
    <div className="qrbox">
      {s.qr ? (
        <img alt="Scan to pair your phone" src={s.qr} draggable={false} />
      ) : (
        <div className="qrwait">
          <LoaderCircle className="spin" />
        </div>
      )}
      <div className="qrtext">
        <h2>Scan to connect</h2>
        <p>Point your phone’s camera at the QR code to pair with this Mac.</p>
        <div className="qrtools">
          <button className="refresh" title="New QR code" aria-label="New QR code" onClick={restart}>
            <RefreshCw size={15} />
            {s.qr ? Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0") : "–:––"}
          </button>
          <i />
          <button
            disabled={!s.url}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(s.url)
                setCopy("Copied")
              } catch {
                setCopy("Blocked")
              }
              setTimeout(() => setCopy("Copy link"), 2200)
            }}
          >
            {copy === "Copied" ? <Check size={15} /> : <Copy size={15} />}
            {copy}
          </button>
        </div>
      </div>
    </div>
  )
}
function Match({ s, link }: { s: State; link: Session }) {
  return (
    <div className="paper match">
      <div className="badge">
        <ShieldCheck />
      </div>
      <h2>{s.phone ? "Check your Mac" : "Is this your phone?"}</h2>
      <p>
        {s.phone
          ? "Compare these numbers and approve the connection on your Mac."
          : "Approve only if these six digits match the ones on your phone."}
      </p>
      <div className="digits">
        {s.code.slice(0, 3)} {s.code.slice(3)}
      </div>
      {s.phone ? (
        <div className="pending">
          <LoaderCircle className="spin" />
          Waiting for approval
        </div>
      ) : (
        <button className="primary big" onClick={link.approve}>
          Approve connection <ChevronRight size={19} />
        </button>
      )}
      <button className="minor" onClick={() => link.end("Pairing canceled.")}>
        {s.phone ? "Cancel" : "Decline"}
      </button>
    </div>
  )
}
export default function App() {
  const [panel, show] = useState<Panel>()
  const [isGuest, setGuest] = useState(smallDevice && !secret)
  const [link, setLink] = useState(() => new Session(secret !== null, native))
  const s = useSyncExternalStore(link.subscribe, link.get)
  useEffect(() => {
    if (!isGuest) void link.start(secret ?? undefined)
  }, [link, isGuest])
  function restart() {
    link.end()
    setGuest(smallDevice && s.phone)
    setLink(new Session(false))
  }
  const setup = !isGuest && !s.phone && (s.phase === "waiting" || s.phase === "starting")
  return (
    <>
      {s.phase === "live" ? (
        s.phone ? (
          <Phone link={link} s={s} show={show} />
        ) : (
          <Mac link={link} s={s} show={show} />
        )
      ) : (
        <main className={"home" + (setup ? "" : " prompt")}>
          <header>
            <Brand />
            <nav>
              <button className="guide" onClick={() => show("guide")}>
                <CircleHelp size={19} />
                How it works
              </button>
              {!s.phone && !isGuest && (
                <button className="download" onClick={() => show("audio")}>
                  <Mic size={17} />
                  Voice setup
                </button>
              )}
            </nav>
          </header>
          <section className="hero">
            {setup ? (
              <div className="intro">
                <h1>
                  Skydive in
                  <br />
                  your pocket.
                </h1>
                <p className="sub">
                  Talk to Skydive from your phone. Watch your Mac’s screens and show it what your camera sees.
                </p>
                <QR s={s} restart={restart} />
                <button className="trust" onClick={() => show("privacy")}>
                  <LockKeyhole size={15} />
                  End-to-end encrypted
                </button>
              </div>
            ) : isGuest ? (
              <div className="paper">
                <div className="badge">
                  <Monitor />
                </div>
                <h2>Start on your Mac</h2>
                <p>
                  Open Pocketdive in your Mac’s menu bar and scan its code with your iPhone camera. You can
                  also pair in a browser at <strong>{location.host}</strong>.
                </p>
                <button
                  className="primary big"
                  onClick={async (e) => {
                    const btn = e.currentTarget
                    try {
                      await navigator.clipboard.writeText(location.origin)
                      btn.textContent = "Copied"
                    } catch {
                      btn.textContent = location.host
                    }
                  }}
                >
                  <Copy size={18} />
                  Copy site address
                </button>
                <button className="minor" onClick={() => setGuest(false)}>
                  I’m on my computer
                </button>
              </div>
            ) : s.phase === "check" ? (
              <Match link={link} s={s} />
            ) : s.phase === "ended" ? (
              <div className="paper">
                <div className="badge">
                  <QrCode />
                </div>
                <h2>Session closed</h2>
                <p>{s.message}</p>
                {s.phone ? (
                  <p>Scan a new QR code on your Mac to reconnect.</p>
                ) : (
                  <button className="primary big" onClick={restart}>
                    <RefreshCw size={18} />
                    New pairing code
                  </button>
                )}
              </div>
            ) : (
              <div className="paper">
                <div className="badge">
                  <Smartphone />
                </div>
                <h2>{s.phase === "reconnecting" ? "Reconnecting…" : "Connecting…"}</h2>
                <p>
                  {s.phase === "reconnecting"
                    ? "Keep Safari open. Your microphone and camera are off while we reconnect to your Mac."
                    : native
                      ? "Keep the Pocketdive menu open on your Mac."
                      : "Keep both devices on this page."}
                </p>
                <div className="pending">
                  <LoaderCircle className="spin" />
                  {s.phase === "reconnecting" ? "Waiting for a connection" : "Creating a private connection"}
                </div>
                <button className="minor" onClick={() => link.end("Pairing canceled.")}>
                  {s.phase === "reconnecting" ? "Close" : "Cancel"}
                </button>
              </div>
            )}
          </section>
        </main>
      )}
      {panel && <Sheet panel={panel} show={show} close={() => show(undefined)} />}
    </>
  )
}
