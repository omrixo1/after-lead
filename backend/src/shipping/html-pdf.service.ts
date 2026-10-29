import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common'

export type HtmlPdfOptions = {
  /** CSS @page size hint — ex. '100mm 150mm' ou 'A4'. */
  pageSize?: string
  /** Marges en mm (défaut 0 pour labels). */
  marginMm?: number
}

/**
 * HTML → PDF via Chromium headless (Playwright).
 * Même document que l’impression navigateur.
 *
 * Env :
 * - PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH / CHROMIUM_PATH : binaire système
 * - PRINT_PDF_DISABLED=1 : force indisponible (tests)
 */
@Injectable()
export class HtmlPdfService {
  private readonly logger = new Logger(HtmlPdfService.name)

  isAvailable(): boolean {
    if (process.env.PRINT_PDF_DISABLED === '1') return false
    return true
  }

  async htmlToPdf(html: string, opts: HtmlPdfOptions = {}): Promise<Buffer> {
    if (process.env.PRINT_PDF_DISABLED === '1') {
      throw new ServiceUnavailableException(
        'Génération PDF désactivée (PRINT_PDF_DISABLED)',
      )
    }
    if (!html?.trim()) {
      throw new ServiceUnavailableException('Document HTML vide')
    }

    let playwright: typeof import('playwright-core')
    try {
      playwright = await import('playwright-core')
    } catch (err) {
      this.logger.warn(
        `playwright-core indisponible: ${err instanceof Error ? err.message : String(err)}`,
      )
      throw new ServiceUnavailableException(
        'PDF serveur indisponible — installez playwright-core / Chromium, ou utilisez le mode Navigateur',
      )
    }

    const executablePath =
      process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
      process.env.CHROMIUM_PATH ||
      process.env.PUPPETEER_EXECUTABLE_PATH ||
      undefined

    let browser: Awaited<ReturnType<typeof playwright.chromium.launch>> | null =
      null
    try {
      browser = await playwright.chromium.launch({
        headless: true,
        executablePath,
        args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
      })
      const page = await browser.newPage()
      await page.setContent(html, { waitUntil: 'networkidle', timeout: 30_000 })
      try {
        await page.evaluate(async () => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const doc = document as any
          if (doc.fonts?.ready) await doc.fonts.ready
          const imgs = Array.from(document.images || [])
          await Promise.all(
            imgs.map((img) =>
              img.decode
                ? img.decode().catch(() => undefined)
                : Promise.resolve(),
            ),
          )
        })
      } catch {
        /* ignore */
      }

      const margin = opts.marginMm ?? 0
      const pdf = await page.pdf({
        printBackground: true,
        preferCSSPageSize: true,
        margin: {
          top: `${margin}mm`,
          right: `${margin}mm`,
          bottom: `${margin}mm`,
          left: `${margin}mm`,
        },
        ...(opts.pageSize && !opts.pageSize.includes('mm')
          ? { format: opts.pageSize as 'A4' }
          : {}),
      })
      return Buffer.from(pdf)
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err)
      this.logger.error(`htmlToPdf failed: ${reason}`)
      throw new ServiceUnavailableException(
        `PDF serveur indisponible (${reason}). Utilisez le mode Navigateur ou « Ouvrir l’aperçu ».`,
      )
    } finally {
      try {
        await browser?.close()
      } catch {
        /* ignore */
      }
    }
  }
}
