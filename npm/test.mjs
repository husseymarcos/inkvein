import assert from "node:assert/strict"
import { PdfDoc, measureWidth, wrapText } from "./dist/index.js"

const doc = new PdfDoc()
doc.setProperties({ title: "Reporte · Q4", creator: "Inkvein" })
doc.setFillColor(16, 36, 78).roundedRect(32, 32, 200, 40, 7, 7)
doc.setTextColor(255, 255, 255).setFont(true, 14).text("Hola Inkvein (WASM)", 44, 56)
doc.addPage()
doc.setTextColor(16, 36, 78).setFont(false, 10).text("Página 2 de 2", 32, 48)

assert.equal(doc.getNumberOfPages(), 2)
assert.ok(measureWidth("Hola", 12, true) > 20)
assert.equal(wrapText("uno dos tres cuatro", 12, false, 40).length > 1, true)

const bytes = await doc.toBytes()
const text = Buffer.from(bytes).toString("latin1")
assert.ok(text.startsWith("%PDF-1.4\n"), "missing PDF header")
assert.ok(text.includes("Hola Inkvein \\(WASM\\)"), "missing escaped text")
assert.ok(text.includes("/Count 2"), "missing 2 pages")
assert.ok(text.endsWith("%%EOF\n"), "missing EOF")

console.log(`PASS npm/test.mjs (${bytes.length} bytes, 2 pages)`)
