import QRCode from "qrcode";

const enc = new TextEncoder();
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join("");
const bytesFrom = (s: string) =>
  Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (x) =>
    x.charCodeAt(0),
  );
export const token = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
type Field = "hello" | "offer" | "answer";
type Description = { sdp: string; type: "offer" | "answer" };

async function complete(
  pc: RTCPeerConnection,
  desc: RTCSessionDescriptionInit,
) {
  await pc.setLocalDescription(desc);
  if (pc.iceGatheringState !== "complete")
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        pc.removeEventListener("icegatheringstatechange", changed);
        resolve();
      };
      const changed = () => {
        if (pc.iceGatheringState === "complete") done();
      };
      const timer = setTimeout(done, 5000);
      pc.addEventListener("icegatheringstatechange", changed);
      changed();
    });
  if (!pc.localDescription) throw Error("The connection was closed.");
  return pc.localDescription.toJSON() as Description;
}

// Derive a comparison code from the actual DTLS identities on this connection.
// Each peer verifies the other's SDP fingerprint during the WebRTC handshake.
async function compare(a: Description, b: Description) {
  const fingerprints = [a, b].map((d) =>
    d.sdp.match(/^a=fingerprint:sha-256 ([0-9a-f:]+)/im)?.[1].toUpperCase(),
  );
  if (fingerprints.some((v) => !v))
    throw Error("Could not verify this connection.");
  const hash = await crypto.subtle.digest(
    "SHA-256",
    enc.encode(fingerprints.join("/")),
  );
  return String(new DataView(hash).getUint32(0) % 1000000).padStart(6, "0");
}
export class Invite {
  constructor(private recovering = false) {}
  private id = "";
  private key!: CryptoKey;
  private owner = token();
  private abort = new AbortController();
  private created = false;
  private turn = false;
  expires = Date.now() + 300000;
  private check() {
    if (this.abort.signal.aborted || Date.now() > this.expires)
      throw Error("This code expired. Make a new one on your Mac.");
  }
  private async api(action: string, slot?: Field, box?: string) {
    const closing = action === "end";
    if (!closing) this.check();
    const payload = {
      action,
      id: this.id,
      slot,
      box,
      owner:
        closing ||
        action === "turn" ||
        action === "create" ||
        (action === "send" && slot === "offer")
          ? this.owner
          : undefined,
    };
    const perform = () =>
      fetch("/api/pair", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
        cache: "no-store",
        signal: closing
          ? undefined
          : AbortSignal.any([this.abort.signal, AbortSignal.timeout(10000)]),
        keepalive: closing,
      });
    // The phone may detect a network switch before the Mac does. Wait
    // for its one-use room, reusing the same nonce and encrypted message.
    const attempt = async () => {
      for (;;) {
        // The owner's final keepalive request must outlive the polling loop.
        if (!closing && this.abort.signal.aborted)
          throw Error("Connection canceled.");
        try {
          const r = await perform();
          if (
            !this.recovering ||
            (r.status < 500 &&
              !(action === "send" && slot === "hello" && r.status === 410))
          )
            return r;
        } catch (e) {
          if (!this.recovering || this.abort.signal.aborted) throw e;
        }
        this.check();
        await delay(1100);
      }
    };
    let response = await attempt();
    if (!closing && (response.status === 410 || response.status >= 500)) {
      await delay(850);
      this.check();
      response = await perform();
    }
    if (response.status === 410)
      throw Error(
        "This code has expired or was used. Scan a new code on your Mac.",
      );
    if (response.status === 409)
      throw Error("This code is already in use. Make a new code on your Mac.");
    if (!response.ok)
      throw Error("Pairing is unavailable. Check your network and try again.");
    return response.json();
  }
  private async setup(secret: string) {
    if (!/^[a-zA-Z0-9_-]{43}$/.test(secret))
      throw Error("Incomplete link. Scan the QR code again.");
    const raw = bytesFrom(secret);
    this.id = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", raw)));
    this.key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, [
      "encrypt",
      "decrypt",
    ]);
  }
  private async send(field: Field, value: unknown) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: enc.encode(field) },
      this.key,
      enc.encode(JSON.stringify(value)),
    );
    await this.api(
      "send",
      field,
      base64(new Uint8Array([...iv, ...new Uint8Array(cipher)])),
    );
  }
  private async read<T>(field: Field): Promise<T> {
    for (;;) {
      this.check();
      const { box } = await this.api("read", field);
      if (box) {
        const data = bytesFrom(box);
        const plain = await crypto.subtle.decrypt(
          {
            name: "AES-GCM",
            iv: data.slice(0, 12),
            additionalData: enc.encode(field),
          },
          this.key,
          data.slice(12),
        );
        return JSON.parse(new TextDecoder().decode(plain));
      }
      await delay(field === "hello" ? 1900 : 500);
    }
  }
  async open() {
    const secret = base64(crypto.getRandomValues(new Uint8Array(32)))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .slice(0, 43);
    await this.setup(secret);
    this.turn = (await this.api("create")).turn;
    this.created = true;
    const url = location.origin + "/#join=" + secret;
    const qr = await QRCode.toDataURL(url, {
      margin: 4,
      width: 600,
      errorCorrectionLevel: "M",
      color: { dark: "#091f40", light: "#ffffff" },
    });
    return { qr, url };
  }
  async host(pc: RTCPeerConnection, started: () => void) {
    const nonce = await this.read<string>("hello");
    started();
    let iceServers: RTCIceServer[] | undefined;
    if (this.turn) {
      try {
        const result = await this.api("turn");
        if (Array.isArray(result.iceServers)) {
          pc.setConfiguration({
            ...pc.getConfiguration(),
            iceServers: result.iceServers,
          });
          iceServers = result.iceServers;
        }
      } catch {
        /* Keep direct connections available during TURN outages. */
      }
    }
    const offer = await complete(pc, await pc.createOffer());
    await this.send("offer", { nonce, offer, iceServers });
    const { nonce: echo, answer } = await this.read<{
      nonce: string;
      answer: Description;
    }>("answer");
    if (nonce !== echo || answer.type !== "answer")
      throw Error("This phone could not be verified.");
    const code = await compare(offer, answer);
    await pc.setRemoteDescription(answer);
    return code;
  }
  async join(secret: string, pc: RTCPeerConnection, prepare: () => void) {
    await this.setup(secret);
    const nonce = token();
    await this.send("hello", nonce);
    const {
      nonce: echo,
      offer,
      iceServers,
    } = await this.read<{
      nonce: string;
      offer: Description;
      iceServers?: RTCIceServer[];
    }>("offer");
    if (echo !== nonce || offer.type !== "offer")
      throw Error("This Mac could not be verified.");
    if (iceServers) {
      if (
        !iceServers.every((i) =>
          [i.urls]
            .flat()
            .every((url) =>
              /^(?:stun|turn|turns):(?:turn|stun)\.cloudflare\.com:\d+(?:\?transport=(udp|tcp))?$/.test(
                url,
              ),
            ),
        )
      )
        throw Error("Unexpected TURN service.");
      pc.setConfiguration({ ...pc.getConfiguration(), iceServers });
    }
    await pc.setRemoteDescription(offer);
    prepare();
    const answer = await complete(pc, await pc.createAnswer());
    const code = await compare(offer, answer);
    await this.send("answer", { nonce, answer });
    return code;
  }
  dispose() {
    this.abort.abort();
    if (this.created) {
      this.created = false;
      void this.api("end").catch(() => {});
    }
  }
}
