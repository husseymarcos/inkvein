export type WasmSource = Uint8Array | ArrayBuffer | URL | string

export type PdfDocOptions = {
  width?: number
  height?: number
}

export declare function initInkvein(source?: WasmSource): Promise<void>
export declare function renderDoc(input: Uint8Array): Promise<Uint8Array>
export declare function measureWidth(
  text: string,
  size: number,
  bold: boolean,
): number
export declare function wrapText(
  text: string,
  size: number,
  bold: boolean,
  maxWidth: number,
): Array<string>

export declare class PdfDoc {
  readonly width: number
  readonly height: number
  constructor(options?: PdfDocOptions)
  addPage(): this
  setPage(page: number): this
  getNumberOfPages(): number
  setProperties(props: { title?: string; creator?: string }): this
  setFillColor(r: number, g: number, b: number): this
  setDrawColor(r: number, g: number, b: number): this
  setTextColor(r: number, g: number, b: number): this
  setLineWidth(w: number): this
  setFont(bold: boolean, size: number): this
  getTextWidth(text: string): number
  splitTextToSize(text: string, width: number): Array<string>
  rect(x: number, y: number, w: number, h: number): this
  roundedRect(
    x: number,
    y: number,
    w: number,
    h: number,
    rx: number,
    ry: number,
  ): this
  line(x1: number, y1: number, x2: number, y2: number): this
  triangle(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    x3: number,
    y3: number,
  ): this
  text(
    input: string | Array<string>,
    x: number,
    y: number,
    align?: "left" | "right" | "center",
    lineHeightFactor?: number,
  ): this
  addJpeg(
    src: string | Uint8Array,
    x: number,
    y: number,
    w: number,
    h: number,
  ): this
  addPng(
    src: Uint8Array,
    x: number,
    y: number,
    w: number,
    h: number,
  ): Promise<this>
  encode(): Uint8Array
  toBytes(): Promise<Uint8Array>
  toBlob(): Promise<Blob>
}
