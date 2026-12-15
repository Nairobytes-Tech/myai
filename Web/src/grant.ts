// SPDX-License-Identifier: GPL-3.0-only
import { isSecret } from "./pair"

// A browser profile gets one non-exportable wrapping key. It grants no
// access without the authenticated ciphertext held in the paired tab.
// An untrusted script running in this origin can still use the key.
const slot = "pocketdive.rejoin.v2"
const aad = new TextEncoder().encode(slot)
export type Grant = { key: string; menu: boolean; display: string }
let revision = 0
let wrapping: Promise<CryptoKey> | undefined

async function browserKey() {
  if (wrapping) return wrapping
  wrapping = openKey()
  return wrapping
}

async function openKey(): Promise<CryptoKey> {
  const fresh = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ])
  return new Promise<CryptoKey>((resolve, reject) => {
    const fail = () => reject(Error("Browser storage unavailable"))
    const timer = window.setTimeout(fail, 3000)
    const open = indexedDB.open("pocketdive", 1)
    open.onupgradeneeded = () => open.result.createObjectStore("keys")
    open.onerror = open.onblocked = fail
    open.onsuccess = () => {
      const db = open.result
      try {
        // Serialize first use in two tabs in a single read/write transaction.
        const tx = db.transaction("keys", "readwrite")
        const store = tx.objectStore("keys")
        const read = store.get("wrap")
        read.onsuccess = () => {
          if (read.result === undefined) store.add(fresh, "wrap")
        }
        tx.oncomplete = () => {
          clearTimeout(timer)
          resolve(read.result ?? fresh)
        }
        tx.onabort = fail
      } catch {
        fail()
      } finally {
        db.close()
      }
    }
  })
}

export function forget() {
  ++revision
  try {
    sessionStorage.removeItem("pocketdive.rejoin.v1")
    sessionStorage.removeItem(slot)
  } catch {
    // Storage may be blocked.
  }
}

export async function restore(): Promise<Grant | undefined> {
  try {
    sessionStorage.removeItem("pocketdive.rejoin.v1")
    const value = sessionStorage.getItem(slot)
    if (!value) return
    if (!window.opener && window.top === window && value.length < 2048) {
      const data = Uint8Array.from(atob(value), (ch) => ch.charCodeAt(0))
      const plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: data.slice(0, 12), additionalData: aad },
        await browserKey(),
        data.slice(12),
      )
      const grant = JSON.parse(new TextDecoder().decode(plain))
      if (isSecret(grant?.key) && typeof grant.menu === "boolean" && typeof grant.display === "string")
        return grant
    }
  } catch {
    // A missing key, another browser or changed bytes require a fresh scan.
  }
  forget()
}

export async function save(grant: Grant) {
  const version = ++revision
  try {
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const box = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: aad },
      await browserKey(),
      new TextEncoder().encode(JSON.stringify(grant)),
    )
    // Closing the session or saving a newer selection wins over an in-flight write.
    if (version !== revision) return false
    sessionStorage.setItem(slot, btoa(String.fromCharCode(...iv, ...new Uint8Array(box))))
    return true
  } catch {
    // Never substitute plaintext, localStorage or a cookie.
    if (version === revision) forget()
    return false
  }
}
