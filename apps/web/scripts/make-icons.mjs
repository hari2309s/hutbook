// Draws the app icons: a green square with three white lines, like a page in
// a hut logbook. No illustration. Uses only Node's built-in zlib.
// Run with: node scripts/make-icons.mjs

import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { deflateSync } from "node:zlib"

const GREEN = [0x0a, 0x62, 0x44]
const WHITE = [0xff, 0xff, 0xff]
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "icons")
mkdirSync(out, { recursive: true })

// Lines sit inside the central 60% so the icon survives a round mask.
const LINES = [
  { y: 0.36, from: 0.28, to: 0.72 },
  { y: 0.5, from: 0.28, to: 0.72 },
  { y: 0.64, from: 0.28, to: 0.56 },
]
const THICKNESS = 0.06

function pixel(x, y) {
  for (const l of LINES) {
    if (Math.abs(y - l.y) <= THICKNESS / 2 && x >= l.from && x <= l.to) return WHITE
  }
  return GREEN
}

function png(size) {
  const raw = Buffer.alloc((size * 3 + 1) * size)
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixel((x + 0.5) / size, (y + 0.5) / size)
      const i = y * (size * 3 + 1) + 1 + x * 3
      raw[i] = r
      raw[i + 1] = g
      raw[i + 2] = b
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type), data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(body))
    return Buffer.concat([len, body, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ])
}

function crc32(buf) {
  let c = 0xffffffff
  for (const byte of buf) {
    c ^= byte
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  }
  return (c ^ 0xffffffff) >>> 0
}

for (const [name, size] of [
  ["icon-192.png", 192],
  ["icon-512.png", 512],
  ["apple-touch-icon.png", 180],
]) {
  writeFileSync(join(out, name), png(size))
}

const svgLines = LINES.map(
  (l) => `<rect x="${l.from * 64}" y="${(l.y - THICKNESS / 2) * 64}" width="${(l.to - l.from) * 64}" height="${THICKNESS * 64}" fill="#fff"/>`,
).join("")
writeFileSync(
  join(out, "favicon.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#0A6244"/>${svgLines}</svg>\n`,
)
console.log(`Icons written to ${out}`)
