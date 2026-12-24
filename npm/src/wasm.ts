type InkveinExports = {
  memory: WebAssembly.Memory
  __wasm_call_ctors?: () => void
  blood_alloc: (size: number, align: number) => number
  blood_free: (ptr: number, size: number) => void
  inkvein_render_doc: (
    inPtr: number,
    inLen: number,
    outPtr: number,
    outLen: number,
  ) => number
}

export type WasmSource = Uint8Array | ArrayBuffer | URL | string

let ready: Promise<InkveinExports> | null = null

function decodeDataUrl(url: string): ArrayBuffer {
  const comma = url.indexOf(",")
  const bin = atob(comma >= 0 ? url.slice(comma + 1) : url)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out.buffer
}

async function resolveWasmBytes(source?: WasmSource): Promise<ArrayBuffer> {
  if (source instanceof ArrayBuffer) return source
  if (source instanceof Uint8Array) {
    return source.buffer.slice(
      source.byteOffset,
      source.byteOffset + source.byteLength,
    ) as ArrayBuffer
  }
  const url =
    source === undefined
      ? new URL("../inkvein.wasm", import.meta.url)
      : typeof source === "string"
        ? source
        : source.href
  const href = typeof url === "string" ? url : url.href
  if (href.startsWith("data:")) return decodeDataUrl(href)
  if (href.startsWith("file:")) {
    const { readFile } = await import("node:fs/promises")
    const buf = await readFile(new URL(href))
    return buf.buffer.slice(
      buf.byteOffset,
      buf.byteOffset + buf.byteLength,
    ) as ArrayBuffer
  }
  const res = await fetch(href)
  if (!res.ok) {
    throw new Error(`Failed to load inkvein.wasm (${res.status})`)
  }
  return res.arrayBuffer()
}

export function initInkvein(source?: WasmSource): Promise<void> {
  if (!ready || source !== undefined) {
    ready = (async () => {
      const buffer = await resolveWasmBytes(source)
      const { instance } = await WebAssembly.instantiate(buffer)
      const exports = instance.exports as unknown as InkveinExports
      exports.__wasm_call_ctors?.()
      return exports
    })()
  }
  return ready.then(() => undefined)
}

async function ensureExports(): Promise<InkveinExports> {
  if (!ready) await initInkvein()
  return ready!
}

export async function renderDoc(input: Uint8Array): Promise<Uint8Array> {
  const e = await ensureExports()
  const inPtr = e.blood_alloc(input.length, 16) >>> 0
  new Uint8Array(e.memory.buffer, inPtr, input.length).set(input)
  let cap = Math.max(65536, input.length * 3)
  let outPtr = e.blood_alloc(cap, 16) >>> 0
  let needed = e.inkvein_render_doc(inPtr, input.length, outPtr, cap) >>> 0
  if (needed > cap) {
    e.blood_free(outPtr, cap)
    cap = needed
    outPtr = e.blood_alloc(cap, 16) >>> 0
    needed = e.inkvein_render_doc(inPtr, input.length, outPtr, cap) >>> 0
  }
  const pdf = new Uint8Array(e.memory.buffer, outPtr, needed).slice()
  e.blood_free(inPtr, input.length)
  e.blood_free(outPtr, cap)
  return pdf
}
