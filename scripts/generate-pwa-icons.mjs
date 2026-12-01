// Gera ícones PWA e splash screens do Vision X sem dependências externas.
import { deflateSync, crc32 } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'

const PUBLIC = new URL('../public/', import.meta.url)

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body) >>> 0, 0)
  return Buffer.concat([length, body, crc])
}

function png(width, height, draw) {
  const rowLength = width * 4
  const raw = Buffer.alloc((rowLength + 1) * height)
  for (let y = 0; y < height; y += 1) {
    raw[y * (rowLength + 1)] = 0 // filter: none
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a] = draw(x, y, width, height)
      const offset = y * (rowLength + 1) + 1 + x * 4
      raw[offset] = r
      raw[offset + 1] = g
      raw[offset + 2] = b
      raw[offset + 3] = a
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // color type RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// Ícone app: fundo preto (como o logo Vision X) com um X branco centralizado.
function iconDraw(thicknessRatio = 0.055) {
  return (x, y, w, h) => {
    const inset = Math.round(Math.min(w, h) * 0.2)
    const inside = x >= inset && x <= w - inset && y >= inset && y <= h - inset
    const t = Math.max(2, Math.round(Math.min(w, h) * thicknessRatio))
    const onX = inside && (Math.abs((x - inset) - (y - inset)) < t
      || Math.abs((x - inset) + (y - inset) - (w - 1 - 2 * inset)) < t)
    return onX ? [255, 255, 255, 255] : [0, 0, 0, 255]
  }
}

// Splash: fundo sólido que combina com o tema.
function solidDraw(r, g, b) {
  return () => [r, g, b, 255]
}

mkdirSync(PUBLIC, { recursive: true })

const icons = [
  ['apple-touch-icon.png', 180, 180, iconDraw()],
  ['icon-192.png', 192, 192, iconDraw()],
  ['icon-512.png', 512, 512, iconDraw()],
  ['icon-512-maskable.png', 512, 512, iconDraw(0.05)],
  ['favicon.png', 32, 32, iconDraw(0.06)],
]
for (const [name, w, h, draw] of icons) writeFileSync(new URL(name, PUBLIC), png(w, h, draw))

// iPhone 15: viewport 393x852 CSS @3x -> 1179x2556 px (portrait) / 2556x1179 (landscape).
const SPLASH_BG = [0, 0, 0]
const splash = [
  ['splash-1179x2556.png', 1179, 2556],
  ['splash-2556x1179.png', 2556, 1179],
]
for (const [name, w, h] of splash) writeFileSync(new URL(name, PUBLIC), png(w, h, solidDraw(...SPLASH_BG)))

console.log('PWA assets generated')
