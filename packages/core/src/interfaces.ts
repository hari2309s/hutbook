// The boundaries a native shell could replace later. UI code talks to these,
// never to IndexedDB, WebCrypto or WebRTC directly.

/** Signs as this device. The same shape as Subduction's signer. */
export interface Signer {
  /** A 64-byte Ed25519 signature. */
  sign(message: Uint8Array): Uint8Array | Promise<Uint8Array>
  /** The 32-byte Ed25519 public key. */
  verifyingKey(): Uint8Array
}

/** Who this device is. The key never leaves the device except in a recovery file (later). */
export interface Identity {
  /** Hex of the public key. Also the device's peer ID when syncing. */
  readonly deviceId: string
  readonly signer: Signer
  readonly displayName: string
  /** Resolves once the new name is stored on this device. */
  setDisplayName(name: string): Promise<void>
}

/** A position with its accuracy, time and source. Never moved or smoothed. */
export type Position = { lat: number; lon: number; accuracy: number; at: string; source: string }

/** Where the phone is. Asked once per tap: no tracking, no polling. */
export interface Location {
  current(): Promise<Position>
}
