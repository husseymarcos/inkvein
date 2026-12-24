import { measureWidth, wrapText } from "./fonts.js"
import { renderDoc } from "./wasm.js"

type PdfImage = {
  kind: number
  width: number
  height: number
  data: Uint8Array
}

const A4_W = 595.28
const A4_H = 841.89
const UTF8 = new TextEncoder()

function scaled(n: number): number {
  return Math.round(n * 100)
}

function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function toBytes(src: string | Uint8Array): Uint8Array {
  if (src instanceof Uint8Array) return src
  const comma = src.indexOf(",")
  return decodeBase64(comma >= 0 ? src.slice(comma + 1) : src)
}

function parseJpeg(bytes: Uint8Array): {
  width: number
  height: number
  gray: boolean
} {
  let i = 2
  while (i + 3 < bytes.length) {
    if (bytes[i] !== 0xff) {
      i++
      continue
    }
    const marker = bytes[i + 1]
    if (
      marker === 0xd8 ||
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd7)
    ) {
      i += 2
      continue
    }
    if (marker === 0xd9 || marker === 0xda) break
    const len = (bytes[i + 2] << 8) | bytes[i + 3]
    if (
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf)
    ) {
      const height = (bytes[i + 5] << 8) | bytes[i + 6]
      const width = (bytes[i + 7] << 8) | bytes[i + 8]
      const components = bytes[i + 9]
      return { width, height, gray: components === 1 }
    }
    i += 2 + len
  }
  return { width: 1, height: 1, gray: false }
}

async function streamTransform(
  input: Uint8Array,
  stream: DecompressionStream | CompressionStream,
): Promise<Uint8Array> {
  const writer = stream.writable.getWriter()
  const writePromise = writer
    .write(new Uint8Array(input))
    .then(() => writer.close())
  const reader = stream.readable.getReader()
  const chunks: Array<Uint8Array> = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    total += value.length
  }
  await writePromise
  const out = new Uint8Array(total)
  let off = 0
  for (const c of chunks) {
    out.set(c, off)
    off += c.length
  }
  return out
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  if (pa <= pb && pa <= pc) return a
  return pb <= pc ? b : c
}

function unfilterPng(
  raw: Uint8Array,
  width: number,
  height: number,
  bpp: number,
): Uint8Array {
  const stride = width * bpp
  const out = new Uint8Array(height * stride)
  let inOff = 0
  for (let y = 0; y < height; y++) {
    const filter = raw[inOff++]
    const row = y * stride
    const prev = (y - 1) * stride
    for (let x = 0; x < stride; x++) {
      const byte = raw[inOff++]
      const left = x >= bpp ? out[row + x - bpp] : 0
      const up = y > 0 ? out[prev + x] : 0
      const upLeft = y > 0 && x >= bpp ? out[prev + x - bpp] : 0
      let val = byte
      if (filter === 1) val = (byte + left) & 0xff
      else if (filter === 2) val = (byte + up) & 0xff
      else if (filter === 3) val = (byte + ((left + up) >> 1)) & 0xff
      else if (filter === 4) val = (byte + paeth(left, up, upLeft)) & 0xff
      out[row + x] = val
    }
  }
  return out
}

async function parsePng(bytes: Uint8Array): Promise<PdfImage> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let width = 1
  let height = 1
  let colorType = 2
  const idats: Array<Uint8Array> = []
  let idatLen = 0
  let off = 8
  while (off + 8 <= bytes.length) {
    const len = view.getUint32(off)
    const type = String.fromCharCode(
      bytes[off + 4],
      bytes[off + 5],
      bytes[off + 6],
      bytes[off + 7],
    )
    const start = off + 8
    if (type === "IHDR") {
      width = view.getUint32(start)
      height = view.getUint32(start + 4)
      colorType = bytes[start + 9]
    } else if (type === "IDAT") {
      idats.push(bytes.subarray(start, start + len))
      idatLen += len
    } else if (type === "IEND") {
      break
    }
    off = start + len + 4
  }
  const idat = new Uint8Array(idatLen)
  let pos = 0
  for (const chunk of idats) {
    idat.set(chunk, pos)
    pos += chunk.length
  }
  if (colorType === 2 || colorType === 0) {
    return { kind: colorType === 0 ? 4 : 3, width, height, data: idat }
  }
  const inflated = await streamTransform(
    idat,
    new DecompressionStream("deflate"),
  )
  const bpp = colorType === 6 ? 4 : colorType === 4 ? 2 : 3
  const pixels = unfilterPng(inflated, width, height, bpp)
  const rgb = new Uint8Array(width * height * 3)
  for (let i = 0, j = 0; i < pixels.length; i += bpp, j += 3) {
    if (bpp === 4) {
      const a = pixels[i + 3] / 255
      rgb[j] = Math.round(pixels[i] * a + 255 * (1 - a))
      rgb[j + 1] = Math.round(pixels[i + 1] * a + 255 * (1 - a))
      rgb[j + 2] = Math.round(pixels[i + 2] * a + 255 * (1 - a))
    } else if (bpp === 2) {
      const a = pixels[i + 1] / 255
      const g = Math.round(pixels[i] * a + 255 * (1 - a))
      rgb[j] = g
      rgb[j + 1] = g
      rgb[j + 2] = g
    } else {
      rgb[j] = pixels[i]
      rgb[j + 1] = pixels[i + 1]
      rgb[j + 2] = pixels[i + 2]
    }
  }
  const compressed = await streamTransform(
    rgb,
    new CompressionStream("deflate"),
  )
  return { kind: 1, width, height, data: compressed }
}

class ByteWriter {
  private buf: Uint8Array
  private view: DataView
  private len = 0

  constructor(cap = 4096) {
    this.buf = new Uint8Array(cap)
    this.view = new DataView(this.buf.buffer)
  }

  private ensure(extra: number) {
    if (this.len + extra <= this.buf.length) return
    let next = this.buf.length * 2
    while (next < this.len + extra) next *= 2
    const bigger = new Uint8Array(next)
    bigger.set(this.buf.subarray(0, this.len))
    this.buf = bigger
    this.view = new DataView(this.buf.buffer)
  }

  u8(v: number) {
    this.ensure(1)
    this.buf[this.len++] = v & 0xff
  }

  u32(v: number) {
    this.ensure(4)
    this.view.setUint32(this.len, v >>> 0, true)
    this.len += 4
  }

  i32(v: number) {
    this.ensure(4)
    this.view.setInt32(this.len, v | 0, true)
    this.len += 4
  }

  bytes(b: Uint8Array) {
    this.ensure(b.length)
    this.buf.set(b, this.len)
    this.len += b.length
  }

  str(s: string) {
    const b = UTF8.encode(s)
    this.u32(b.length)
    this.bytes(b)
  }

  slice(): Uint8Array {
    return this.buf.subarray(0, this.len)
  }
}

type PageBuffer = {
  ops: number
  buf: ByteWriter
}

export type PdfDocOptions = {
  width?: number
  height?: number
}

export class PdfDoc {
  readonly width: number
  readonly height: number
  private pages: Array<PageBuffer> = [{ ops: 0, buf: new ByteWriter(4096) }]
  private pageIndex = 0
  private images: Array<PdfImage> = []
  private imageKeys = new Map<string, number>()
  private fillKey = -1
  private drawKey = -1
  private textRgb: [number, number, number] = [0, 0, 0]
  private lineWidth = -1
  private fontBold = false
  private fontSize = 12
  private title = ""
  private creator = ""

  constructor(options?: PdfDocOptions) {
    this.width = options?.width ?? A4_W
    this.height = options?.height ?? A4_H
  }

  private page(): PageBuffer {
    return this.pages[this.pageIndex]
  }

  private resetState() {
    this.fillKey = -1
    this.drawKey = -1
    this.lineWidth = -1
  }

  addPage(): this {
    this.pages.push({ ops: 0, buf: new ByteWriter(4096) })
    this.pageIndex = this.pages.length - 1
    this.resetState()
    return this
  }

  setPage(page: number): this {
    this.pageIndex = page - 1
    this.resetState()
    return this
  }

  getNumberOfPages(): number {
    return this.pages.length
  }

  setProperties(props: { title?: string; creator?: string }): this {
    if (props.title) this.title = props.title
    if (props.creator) this.creator = props.creator
    return this
  }

  setFillColor(r: number, g: number, b: number): this {
    const key = (r << 16) | (g << 8) | b
    if (key !== this.fillKey) {
      this.fillKey = key
      const p = this.page()
      p.ops++
      p.buf.u8(1)
      p.buf.u8(r)
      p.buf.u8(g)
      p.buf.u8(b)
    }
    return this
  }

  setDrawColor(r: number, g: number, b: number): this {
    const key = (r << 16) | (g << 8) | b
    if (key !== this.drawKey) {
      this.drawKey = key
      const p = this.page()
      p.ops++
      p.buf.u8(2)
      p.buf.u8(r)
      p.buf.u8(g)
      p.buf.u8(b)
    }
    return this
  }

  setTextColor(r: number, g: number, b: number): this {
    this.textRgb = [r, g, b]
    return this
  }

  setLineWidth(w: number): this {
    const sw = scaled(w)
    if (sw !== this.lineWidth) {
      this.lineWidth = sw
      const p = this.page()
      p.ops++
      p.buf.u8(3)
      p.buf.i32(sw)
    }
    return this
  }

  setFont(bold: boolean, size: number): this {
    this.fontBold = bold
    this.fontSize = size
    return this
  }

  getTextWidth(text: string): number {
    return measureWidth(text, this.fontSize, this.fontBold)
  }

  splitTextToSize(text: string, width: number): Array<string> {
    return wrapText(text, this.fontSize, this.fontBold, width)
  }

  rect(x: number, y: number, w: number, h: number): this {
    const p = this.page()
    p.ops++
    p.buf.u8(4)
    p.buf.i32(scaled(x))
    p.buf.i32(scaled(y))
    p.buf.i32(scaled(w))
    p.buf.i32(scaled(h))
    return this
  }

  roundedRect(
    x: number,
    y: number,
    w: number,
    h: number,
    rx: number,
    ry: number,
  ): this {
    const p = this.page()
    p.ops++
    p.buf.u8(5)
    p.buf.i32(scaled(x))
    p.buf.i32(scaled(y))
    p.buf.i32(scaled(w))
    p.buf.i32(scaled(h))
    p.buf.i32(scaled(rx))
    p.buf.i32(scaled(ry))
    return this
  }

  line(x1: number, y1: number, x2: number, y2: number): this {
    const p = this.page()
    p.ops++
    p.buf.u8(6)
    p.buf.i32(scaled(x1))
    p.buf.i32(scaled(y1))
    p.buf.i32(scaled(x2))
    p.buf.i32(scaled(y2))
    return this
  }

  triangle(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    x3: number,
    y3: number,
  ): this {
    const p = this.page()
    p.ops++
    p.buf.u8(7)
    p.buf.i32(scaled(x1))
    p.buf.i32(scaled(y1))
    p.buf.i32(scaled(x2))
    p.buf.i32(scaled(y2))
    p.buf.i32(scaled(x3))
    p.buf.i32(scaled(y3))
    return this
  }

  text(
    input: string | Array<string>,
    x: number,
    y: number,
    align: "left" | "right" | "center" = "left",
    lineHeightFactor = 1.3,
  ): this {
    const lines = Array.isArray(input) ? input : [input]
    const step = this.fontSize * lineHeightFactor
    const [r, g, b] = this.textRgb
    this.setFillColor(r, g, b)
    const p = this.page()
    const sizeScaled = scaled(this.fontSize)
    const boldByte = this.fontBold ? 1 : 0
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (!line) continue
      let tx = x
      if (align === "right") tx = x - this.getTextWidth(line)
      else if (align === "center") tx = x - this.getTextWidth(line) / 2
      p.ops++
      p.buf.u8(8)
      p.buf.u8(boldByte)
      p.buf.i32(sizeScaled)
      p.buf.i32(scaled(tx))
      p.buf.i32(scaled(y + i * step))
      p.buf.str(line)
    }
    return this
  }

  addJpeg(
    src: string | Uint8Array,
    x: number,
    y: number,
    w: number,
    h: number,
  ): this {
    let idx: number | undefined
    if (typeof src === "string") idx = this.imageKeys.get(src)
    if (idx === undefined) {
      const data = toBytes(src)
      const info = parseJpeg(data)
      idx = this.images.length
      this.images.push({
        kind: 0,
        width: info.width,
        height: info.height,
        data,
      })
      if (typeof src === "string") this.imageKeys.set(src, idx)
    }
    const p = this.page()
    p.ops++
    p.buf.u8(9)
    p.buf.u32(idx)
    p.buf.i32(scaled(x))
    p.buf.i32(scaled(y))
    p.buf.i32(scaled(w))
    p.buf.i32(scaled(h))
    return this
  }

  async addPng(
    src: Uint8Array,
    x: number,
    y: number,
    w: number,
    h: number,
  ): Promise<this> {
    const info = await parsePng(src)
    const idx = this.images.length
    this.images.push(info)
    const p = this.page()
    p.ops++
    p.buf.u8(9)
    p.buf.u32(idx)
    p.buf.i32(scaled(x))
    p.buf.i32(scaled(y))
    p.buf.i32(scaled(w))
    p.buf.i32(scaled(h))
    return this
  }

  encode(): Uint8Array {
    let est = 64 + this.title.length * 3 + this.creator.length * 3
    for (const img of this.images) est += 16 + img.data.length
    for (const p of this.pages) est += 8 + p.buf.slice().length
    const out = new ByteWriter(est)
    out.i32(scaled(this.width))
    out.i32(scaled(this.height))
    out.str(this.title)
    out.str(this.creator)
    out.u32(this.images.length)
    for (const img of this.images) {
      out.u8(img.kind)
      out.u32(img.width)
      out.u32(img.height)
      out.u32(img.data.length)
      out.bytes(img.data)
    }
    out.u32(this.pages.length)
    for (const p of this.pages) {
      out.u32(p.ops)
      out.bytes(p.buf.slice())
    }
    return out.slice()
  }

  async toBytes(): Promise<Uint8Array> {
    return renderDoc(this.encode())
  }

  async toBlob(): Promise<Blob> {
    const pdf = await this.toBytes()
    return new Blob([pdf.buffer as ArrayBuffer], { type: "application/pdf" })
  }
}
