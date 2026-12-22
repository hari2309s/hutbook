// core has no DOM or Node types on purpose, so browser APIs can't creep in.
// These two exist everywhere it runs (browsers and Node), so declare just them.

declare class TextEncoder {
  encode(input?: string): Uint8Array
}

declare class TextDecoder {
  constructor(label?: string, options?: { fatal?: boolean })
  decode(input?: Uint8Array): string
}
