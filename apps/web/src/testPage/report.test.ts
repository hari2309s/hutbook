import { describe, expect, it } from "vitest"
import { buildReport, redact, sameVersion, type ReportInput } from "./report.js"

const base: ReportInput = {
  createdAt: new Date("2026-12-22T12:00:00Z"),
  appName: "Hutbook",
  build: "abc1234 2026-12-22 11:00Z",
  deviceId: "0123456789abcdef",
  name: "Asha",
  browser: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X)",
  installed: true,
  online: false,
  serviceWorker: true,
  persistence: "granted",
  storageUsedMb: 7.9,
  listVersion: "1a2b3c4d",
  itemCount: 3,
  peers: [{ name: "Clara", listVersion: "1a2b3c4d", build: "abc1234 2026-12-22 11:00Z", secondsAgo: 4 }],
  attempts: [
    {
      number: 1,
      role: "start",
      cameraFirst: true,
      steps: [
        { step: "preparing", afterMs: 0 },
        { step: "gathering", afterMs: 12 },
        { step: "code-ready", afterMs: 140, detail: "115 characters" },
        { step: "open", afterMs: 4200 },
      ],
      local: { ipv4: 1, ipv6: 1, mdns: 0, other: 0 },
      remote: { ipv4: 0, ipv6: 0, mdns: 2, other: 0 },
      linkMs: 4200,
      syncMs: 4600,
      bytesSent: 2048,
      bytesReceived: 1536,
      status: "Connected",
      error: "ICE failed for 172.20.10.2:62040 and fe80::1c2b:3d4e:5f60:7182 via 0f3c1a2b-4d5e-4f60-8172-93a4b5c6d7e8.local",
    },
  ],
}

describe("test report", () => {
  it("says it all in plain words", () => {
    const report = buildReport(base)
    expect(report).toContain("Finding this phone on the network")
    expect(report).toContain("Addresses found here: 1 IPv4, 1 IPv6")
    expect(report).toContain("Addresses from the other phone: 2 hidden (.local)")
    expect(report).toContain("Time to direct link: 4.2 s")
    expect(report).toContain("Sent: 2048 bytes")
    expect(report).toContain("Clara: same list (1a2b3c4d), same app")
    expect(report).toContain("camera on while finding addresses: yes")
  })

  it("never contains a network address, even inside an error", () => {
    const report = buildReport(base)
    expect(report).not.toMatch(/172\.20\.10\.2/)
    expect(report).not.toMatch(/fe80::/)
    expect(report).not.toMatch(/0f3c1a2b-4d5e/)
    expect(report).toContain("ICE failed for [address]")
  })

  it("redacts every address form", () => {
    expect(redact("192.168.43.1 and 2001:db8::1 and a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d.local")).toBe(
      "[address] and [address] and [hidden name]",
    )
  })

  it("flags a different list or app build", () => {
    expect(sameVersion({ ...base, peers: [{ ...base.peers[0]!, listVersion: "ffff0000", build: "other" }] })).toBe(
      "Clara: DIFFERENT list (ffff0000), different app build",
    )
    expect(sameVersion({ ...base, peers: [] })).toBe("No other phone heard from yet")
  })
})
