import { describe, expect, it } from "vitest"
import {
  ConnectionCodeError,
  candidateKind,
  detailsFromSdp,
  detailsFromText,
  detailsToText,
  sdpFromDetails,
} from "./connectionCode.js"

const FP =
  "AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89"

// Shaped like Chrome's offer: mDNS host candidates, a TCP candidate to drop.
const CHROME_OFFER = [
  "v=0",
  "o=- 4611731400430051336 2 IN IP4 127.0.0.1",
  "s=-",
  "t=0 0",
  "a=group:BUNDLE 0",
  "a=extmap-allow-mixed",
  "a=msid-semantic: WMS",
  "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
  "c=IN IP4 0.0.0.0",
  "a=candidate:1467250027 1 udp 2122260223 0f3c1a2b-4d5e-4f60-8172-93a4b5c6d7e8.local 54321 typ host generation 0 network-cost 999",
  "a=candidate:2999745851 1 udp 2122194687 a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d.local 60211 typ host generation 0 network-cost 999",
  "a=candidate:1467250027 1 tcp 1518280447 0f3c1a2b-4d5e-4f60-8172-93a4b5c6d7e8.local 9 typ host tcptype active generation 0",
  "a=ice-ufrag:Xq3v",
  "a=ice-pwd:N2wY0pZbLm8sQkV7rTe4hJcF",
  "a=ice-options:trickle",
  `a=fingerprint:sha-256 ${FP}`,
  "a=setup:actpass",
  "a=mid:0",
  "a=sctp-port:5000",
  "a=max-message-size:262144",
  "",
].join("\r\n")

// Shaped like Safari's answer after camera access: raw IPv4 and IPv6 addresses.
const SAFARI_ANSWER = [
  "v=0",
  "o=- 2890844526 2 IN IP4 127.0.0.1",
  "s=-",
  "t=0 0",
  "a=group:BUNDLE 0",
  "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
  "c=IN IP4 0.0.0.0",
  "a=candidate:842163049 1 udp 2113937151 172.20.10.2 62040 typ host generation 0",
  "a=candidate:842163050 1 udp 2113939711 fe80::1c2b:3d4e:5f60:7182 62041 typ host generation 0",
  "a=ice-ufrag:7tQm",
  "a=ice-pwd:Ff9GgHh0Jj1Kk2Ll3Mm4Nn5O",
  `a=fingerprint:sha-256 ${FP}`,
  "a=setup:active",
  "a=mid:0",
  "a=sctp-port:5000",
  "",
].join("\n")

describe("connection details", () => {
  it("keeps only UDP host candidates, once each", () => {
    const d = detailsFromSdp(CHROME_OFFER, "offer")
    expect(d.candidates).toEqual([
      { address: "0f3c1a2b-4d5e-4f60-8172-93a4b5c6d7e8.local", port: 54321 },
      { address: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d.local", port: 60211 },
    ])
    expect(d).toMatchObject({ role: "offer", setup: "actpass", mid: "0", ufrag: "Xq3v" })
  })

  it("round-trips through text for every address kind", () => {
    for (const [sdp, role] of [
      [CHROME_OFFER, "offer"],
      [SAFARI_ANSWER, "answer"],
    ] as const) {
      const d = detailsFromSdp(sdp, role)
      expect(detailsFromText(detailsToText(d))).toEqual(d)
    }
  })

  it("is small enough for one QR code", () => {
    const text = detailsToText(detailsFromSdp(CHROME_OFFER, "offer"))
    expect(text.length).toBeLessThan(160)
  })

  it("ignores line breaks and spaces added by copy and paste", () => {
    const text = detailsToText(detailsFromSdp(SAFARI_ANSWER, "answer"))
    const mangled = ` ${text.slice(0, 20)}\n${text.slice(20)}  \n`
    expect(detailsFromText(mangled)).toEqual(detailsFromText(text))
  })

  it("builds a description that carries everything back", () => {
    const d = detailsFromSdp(SAFARI_ANSWER, "answer")
    const sdp = sdpFromDetails(d)
    expect(sdp).toContain("a=ice-ufrag:7tQm")
    expect(sdp).toContain(`a=fingerprint:sha-256 ${FP}`)
    expect(sdp).toContain("a=setup:active")
    expect(detailsFromSdp(sdp, "answer")).toEqual(d)
  })

  it("rejects damaged codes with a clear error", () => {
    const text = detailsToText(detailsFromSdp(CHROME_OFFER, "offer"))
    expect(() => detailsFromText("")).toThrow(ConnectionCodeError)
    expect(() => detailsFromText("not a code!")).toThrow(/don't belong/)
    expect(() => detailsFromText("this is not a code")).toThrow(/damaged/)
    expect(() => detailsFromText(text.slice(0, 30))).toThrow(/damaged/)
    expect(() => detailsFromText(text + "AAAA")).toThrow(/damaged/)
    // One changed character anywhere is caught.
    for (let i = 0; i < text.length; i++) {
      const swapped = text.slice(0, i) + (text[i] === "A" ? "B" : "A") + text.slice(i + 1)
      expect(() => detailsFromText(swapped)).toThrow(ConnectionCodeError)
    }
  })

  it("names candidate kinds without exposing addresses", () => {
    expect(candidateKind("192.168.43.1")).toBe("ipv4")
    expect(candidateKind("fe80::1")).toBe("ipv6")
    expect(candidateKind("0f3c1a2b-4d5e-4f60-8172-93a4b5c6d7e8.local")).toBe("mdns")
  })
})
