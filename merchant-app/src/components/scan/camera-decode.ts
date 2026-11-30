/**
 * Camera decoding for the scan screens: Code 128 (the label's barcode) AND QR (its public link), from the whole frame.
 *
 * - Both in the frame → the barcode wins (it carries the short code + label version, the QR is the fallback).
 * - Laptop front cameras can deliver a mirrored picture: when a frame gives nothing, the mirrored frame is tried too.
 * - Native `BarcodeDetector` when the browser has it (fast), else the ZXing build bundled with html5-qrcode.
 */

export type ScanHit = { format: string; text: string }

/** One reading of a picture: every code found in it. */
export type FrameReader = (canvas: HTMLCanvasElement) => Promise<ScanHit[]>

const BARCODE = 'code_128'
const QR = 'qr_code'

/** The text to use among the codes seen in one picture: the barcode first, then the QR. */
export function chooseScanHit(hits: ScanHit[]): string | null {
  const clean = hits
    .map((h) => ({ format: h.format, text: h.text.trim() }))
    .filter((h) => h.text.length > 0)
  const barcode = clean.find((h) => h.format === BARCODE)
  if (barcode) return barcode.text
  const qr = clean.find((h) => h.format === QR)
  return qr ? qr.text : null
}

/**
 * One tick of the camera loop: the picture as is; when it gives nothing, every other tick the mirrored picture
 * (so a mirrored camera is read within two ticks without doubling the work of every tick).
 */
export async function scanFrame(
  read: (mirrored: boolean) => Promise<ScanHit[]>,
  tick: number,
): Promise<string | null> {
  const direct = chooseScanHit(await read(false))
  if (direct) return direct
  if (tick % 2 === 1) return chooseScanHit(await read(true))
  return null
}

/** Draws `src` flipped horizontally into `dst` (same size). */
export function drawMirrored(src: HTMLCanvasElement, dst: HTMLCanvasElement): void {
  dst.width = src.width
  dst.height = src.height
  const ctx = dst.getContext('2d')
  if (!ctx) return
  ctx.setTransform(-1, 0, 0, 1, src.width, 0)
  ctx.drawImage(src, 0, 0)
  ctx.setTransform(1, 0, 0, 1, 0, 0)
}

// --- Native BarcodeDetector -------------------------------------------------------------------------------------

type NativeDetector = { detect: (src: CanvasImageSource) => Promise<Array<{ rawValue: string; format: string }>> }
type NativeDetectorCtor = {
  new (opts?: { formats?: string[] }): NativeDetector
  getSupportedFormats?: () => Promise<string[]>
}

async function nativeReader(): Promise<FrameReader | null> {
  const Ctor = (globalThis as unknown as { BarcodeDetector?: NativeDetectorCtor }).BarcodeDetector
  if (!Ctor) return null
  try {
    const supported = (await Ctor.getSupportedFormats?.()) ?? [BARCODE, QR]
    if (!supported.includes(BARCODE) || !supported.includes(QR)) return null
    const detector = new Ctor({ formats: [BARCODE, QR] })
    return async (canvas) => {
      const found = await detector.detect(canvas)
      return found.map((f) => ({ format: f.format, text: f.rawValue }))
    }
  } catch {
    return null
  }
}

// --- ZXing fallback (bundled with html5-qrcode) -------------------------------------------------------------------

type ZXingResult = { getText: () => string }
type ZXingReader = { setHints: (h: Map<unknown, unknown>) => void; decode: (b: unknown) => ZXingResult }
type ZXingApi = {
  BarcodeFormat: { CODE_128: unknown; QR_CODE: unknown }
  DecodeHintType: { POSSIBLE_FORMATS: unknown; TRY_HARDER: unknown }
  MultiFormatReader: new () => ZXingReader
  RGBLuminanceSource: new (lum: Uint8ClampedArray, width: number, height: number) => unknown
  HybridBinarizer: new (src: unknown) => unknown
  BinaryBitmap: new (binarizer: unknown) => unknown
}

async function loadZXing(): Promise<ZXingApi> {
  const mod = (await import('html5-qrcode/third_party/zxing-js.umd')) as unknown as { default?: ZXingApi } & ZXingApi
  return mod.default && mod.default.MultiFormatReader ? mod.default : mod
}

/** RGBA → one luminance byte per pixel (what ZXing reads). */
export function toLuminance(rgba: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height)
  for (let i = 0, p = 0; p < out.length; i += 4, p += 1) {
    out[p] = (rgba[i]! * 77 + rgba[i + 1]! * 150 + rgba[i + 2]! * 29) >> 8
  }
  return out
}

async function zxingReader(): Promise<FrameReader> {
  const Z = await loadZXing()
  const make = (format: unknown): ZXingReader => {
    const reader = new Z.MultiFormatReader()
    reader.setHints(
      new Map<unknown, unknown>([
        [Z.DecodeHintType.POSSIBLE_FORMATS, [format]],
        [Z.DecodeHintType.TRY_HARDER, true],
      ]),
    )
    return reader
  }
  // One reader per format: the barcode is tried first, the QR only when there is no barcode in the picture.
  const code128 = make(Z.BarcodeFormat.CODE_128)
  const qr = make(Z.BarcodeFormat.QR_CODE)
  return async (canvas) => {
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx || canvas.width === 0 || canvas.height === 0) return []
    const { width, height } = canvas
    const lum = toLuminance(ctx.getImageData(0, 0, width, height).data, width, height)
    const bitmap = (src: Uint8ClampedArray, w: number) =>
      new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.RGBLuminanceSource(src, w, height)))
    // ZXing's 1D reader gives up when the QR printed next to the barcode looks like a false start pattern, so the
    // barcode is also looked for in side windows that leave the QR out.
    for (const [from, to] of BARCODE_WINDOWS) {
      const x0 = Math.round(width * from)
      const w = Math.round(width * to) - x0
      try {
        const src = x0 === 0 && w === width ? lum : cropColumns(lum, width, height, x0, w)
        return [{ format: BARCODE, text: code128.decode(bitmap(src, w)).getText() }]
      } catch {
        /* no barcode in this window */
      }
    }
    try {
      return [{ format: QR, text: qr.decode(bitmap(lum, width)).getText() }]
    } catch {
      return []
    }
  }
}

/** Horizontal windows (fractions of the width) where the barcode is looked for: whole frame, then the sides/centre. */
const BARCODE_WINDOWS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [0.35, 1],
  [0, 0.65],
  [0.2, 0.8],
]

/** Keeps `w` columns starting at `x0` of a luminance picture. */
export function cropColumns(lum: Uint8ClampedArray, width: number, height: number, x0: number, w: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * height)
  for (let y = 0; y < height; y += 1) {
    out.set(lum.subarray(y * width + x0, y * width + x0 + w), y * w)
  }
  return out
}

/** The best reader this browser offers. A failing native detector falls back to ZXing for good. */
export async function createFrameReader(): Promise<FrameReader> {
  const native = await nativeReader()
  if (!native) return zxingReader()
  let fallback: FrameReader | null = null
  return async (canvas) => {
    if (!fallback) {
      try {
        // Finding nothing is normal; ZXing only takes over when the native detector throws.
        return await native(canvas)
      } catch {
        fallback = await zxingReader()
      }
    }
    return fallback(canvas)
  }
}
