# inkvein

Fast, zero-dependency PDF 1.4 generator powered by [Inkvein](https://github.com/husseymarcos/inkvein) compiled to WebAssembly (`~19 KB` gzipped).

Works in browsers (Vite, Next.js, Webpack), Node.js 22+, Bun, and Cloudflare Workers.

## Install

```sh
npm install inkvein
# or
bun add inkvein
```

## Usage

```ts
import { PdfDoc } from "inkvein"

const doc = new PdfDoc()
doc.setProperties({ title: "Sales Report", creator: "MyApp" })
doc.setFillColor(16, 36, 78).roundedRect(32, 32, 220, 44, 7, 7)
doc
  .setTextColor(255, 255, 255)
  .setFont(true, 14)
  .text("Monthly Summary", 44, 58)

const bytes = await doc.toBytes() // Uint8Array
// or in the browser:
const blob = await doc.toBlob()   // Blob (application/pdf)
```

If your app serves a strict `Content-Security-Policy`, allow WebAssembly compilation with `script-src 'self' 'wasm-unsafe-eval'`.

To supply a custom `.wasm` URL or bytes (for example in Cloudflare Workers):

```ts
import { initInkvein } from "inkvein"
import wasmUrl from "inkvein/inkvein.wasm?url"

await initInkvein(wasmUrl)
```
