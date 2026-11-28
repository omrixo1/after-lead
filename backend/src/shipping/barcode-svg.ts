import { Logger } from '@nestjs/common'
import bwipjs from 'bwip-js'

const logger = new Logger('BarcodeSvg')

export type BarcodeSvgOptions = { scale?: number; height?: number; widthMm?: number }

/** SVG inline pour impression HTML (QR / Code128). Chaîne vide si le texte est vide ou si bwip échoue. */
export async function barcodeSvg(
  bcid: 'qrcode' | 'code128',
  text: string,
  opts?: BarcodeSvgOptions,
): Promise<string> {
  const raw = text?.trim()
  if (!raw) return ''
  try {
    const height =
      typeof opts?.height === 'number'
        ? opts.height
        : bcid === 'code128'
          ? 10
          : undefined
    const svg = await bwipjs.toSVG({
      bcid,
      text: raw,
      scale: opts?.scale ?? (bcid === 'qrcode' ? 4 : 2),
      ...(height != null ? { height } : {}),
      includetext: false,
    })
    let out = typeof svg === 'string' ? svg : String(svg)
    if (bcid === 'qrcode' && !/\swidth=/.test(out)) {
      const mm = opts?.widthMm ?? 30
      out = out.replace('<svg ', `<svg width="${mm}mm" height="${mm}mm" `)
    }
    if (bcid === 'code128' && !/\swidth=/.test(out)) {
      out = out.replace('<svg ', '<svg width="58mm" height="12mm" ')
    }
    return out
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err)
    logger.warn(`bwip ${bcid} a échoué (${raw.length} car.) : ${reason}`)
    return ''
  }
}

/** Printed Code128 geometry: a bar module of 0.375 mm = 3 dots of a 203 dpi thermal printer (scanners read ≥ 0.33 mm), bars 16 mm high, 3 mm quiet zones. */
export const LABEL_BARCODE = { moduleMm: 0.375, heightMm: 16, quietMm: 3 } as const

/**
 * Code128 of a label, sized in millimetres (not scaled to its container): the exact module width keeps it readable
 * from 30 cm with a basic USB scanner. The quiet zones are part of the SVG.
 */
export async function code128LabelSvg(text: string): Promise<string> {
  const raw = text?.trim()
  if (!raw) return ''
  try {
    const svg = bwipjs.toSVG({ bcid: 'code128', text: raw, scale: 1, height: 15, includetext: false })
    const out = typeof svg === 'string' ? svg : String(svg)
    const m = /viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/.exec(out)
    if (!m) return ''
    const modules = Number(m[1])
    const { moduleMm, heightMm, quietMm } = LABEL_BARCODE
    const q = quietMm / moduleMm
    const widthMm = Math.round((modules + 2 * q) * moduleMm * 100) / 100
    // Bars are redrawn inside a white box that adds the quiet zones on both sides.
    const inner = out.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" width="${widthMm}mm" height="${heightMm}mm" ` +
      `viewBox="${-q} 0 ${modules + 2 * q} ${m[2]}" preserveAspectRatio="none" shape-rendering="crispEdges">` +
      `<rect x="${-q}" y="0" width="${modules + 2 * q}" height="${m[2]}" fill="#fff"/>${inner}</svg>`
    )
  } catch (err) {
    logger.warn(`bwip code128 a échoué (${raw.length} car.) : ${err instanceof Error ? err.message : String(err)}`)
    return ''
  }
}
