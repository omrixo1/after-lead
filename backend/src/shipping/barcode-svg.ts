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
