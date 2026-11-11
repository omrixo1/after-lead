import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common'
import type { Browser, Page } from 'playwright-core'

import { apiMessage } from '../common/api-text'

export type HtmlPdfOptions = {
  /** CSS @page size hint — ex. '100mm 150mm' ou 'A4'. */
  pageSize?: string
  /** Marges en mm (défaut 0 pour labels). */
  marginMm?: number
}

function envInt(name: string, fallback: number): number {
  const n = Number(process.env[name])
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback
}

class RenderTimeoutError extends Error {}

/** Fusionne plusieurs PDF en un seul document (pages dans l’ordre). */
export async function mergePdfBuffers(pdfs: Buffer[]): Promise<Buffer> {
  if (pdfs.length === 0) return Buffer.alloc(0)
  if (pdfs.length === 1) return pdfs[0]!
  const { PDFDocument } = await import('pdf-lib')
  const merged = await PDFDocument.create()
  for (const buf of pdfs) {
    const src = await PDFDocument.load(buf)
    const pages = await merged.copyPages(src, src.getPageIndices())
    for (const p of pages) merged.addPage(p)
  }
  return Buffer.from(await merged.save())
}

/**
 * HTML → PDF via one shared headless Chromium (Playwright). Même document que l’impression navigateur.
 *
 * The server is shared with another product, so Chromium is bounded:
 * - one browser process, at most PRINT_PDF_CONCURRENCY pages at once (default 2), others wait in a
 *   queue of at most PRINT_PDF_QUEUE_MAX jobs (default 50, beyond that: 503);
 * - PRINT_PDF_RENDER_TIMEOUT_MS per render (default 30 s, page closed on timeout; two timeouts in a
 *   row restart the browser);
 * - relaunched on the next job after a crash (the interrupted job is retried once);
 * - closed after PRINT_PDF_IDLE_CLOSE_MS without jobs (default 5 min) to give the memory back.
 *
 * Env : PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH / CHROMIUM_PATH (binaire système),
 * PRINT_PDF_DISABLED=1 (force indisponible).
 */
@Injectable()
export class HtmlPdfService implements OnModuleDestroy {
  private readonly logger = new Logger(HtmlPdfService.name)
  private readonly concurrency = envInt('PRINT_PDF_CONCURRENCY', 2)
  private readonly queueMax = envInt('PRINT_PDF_QUEUE_MAX', 50)
  private readonly timeoutMs = envInt('PRINT_PDF_RENDER_TIMEOUT_MS', 30_000)
  private readonly idleCloseMs = envInt('PRINT_PDF_IDLE_CLOSE_MS', 5 * 60_000)

  private browser: Browser | null = null
  private launching: Promise<Browser> | null = null
  private active = 0
  private readonly waiting: Array<() => void> = []
  private idleTimer: NodeJS.Timeout | null = null
  private consecutiveTimeouts = 0
  private lastFailure: { at: string; reason: string } | null = null

  isAvailable(): boolean {
    if (process.env.PRINT_PDF_DISABLED === '1') return false
    return true
  }

  /** Pool state for the admin print health check. */
  stats(): {
    browserRunning: boolean
    active: number
    queued: number
    concurrency: number
    timeoutMs: number
    lastFailure: { at: string; reason: string } | null
  } {
    return {
      browserRunning: Boolean(this.browser?.isConnected()),
      active: this.active,
      queued: this.waiting.length,
      concurrency: this.concurrency,
      timeoutMs: this.timeoutMs,
      lastFailure: this.lastFailure,
    }
  }

  async htmlToPdf(html: string, opts: HtmlPdfOptions = {}): Promise<Buffer> {
    if (process.env.PRINT_PDF_DISABLED === '1') {
      this.logger.error('htmlToPdf refused: PRINT_PDF_DISABLED=1')
      throw new ServiceUnavailableException(apiMessage('print.unavailable'))
    }
    if (!html?.trim()) {
      throw new BadRequestException(apiMessage('print.emptyDocument'))
    }

    await this.acquire()
    try {
      try {
        return await this.renderWithTimeout(html, opts)
      } catch (err) {
        // Chromium died under this job: relaunch and retry once.
        if (err instanceof RenderTimeoutError || this.browser?.isConnected()) throw err
        this.logger.warn(`Chromium disconnected during a render, retrying once: ${this.reason(err)}`)
        return await this.renderWithTimeout(html, opts)
      }
    } catch (err) {
      const reason = err instanceof RenderTimeoutError ? `timeout ${this.timeoutMs} ms` : this.reason(err)
      this.logger.error(`htmlToPdf failed: ${reason}`)
      this.lastFailure = { at: new Date().toISOString(), reason: reason.slice(0, 200) }
      throw new ServiceUnavailableException(apiMessage('print.unavailable'))
    } finally {
      this.release()
    }
  }

  /**
   * Large batches are rendered `perRender` items at a time and merged: Chromium memory grows with the
   * pages of one render (400 labels in one render ≈ 2× the peak of 8 renders of 50), and each chunk
   * stays well under the render timeout while other users' jobs can interleave between chunks.
   */
  async htmlToPdfChunked<T>(
    items: T[],
    perRender: number,
    build: (chunk: T[]) => string,
    opts: HtmlPdfOptions = {},
  ): Promise<Buffer> {
    if (items.length <= perRender) return this.htmlToPdf(build(items), opts)
    const parts: Buffer[] = []
    for (let i = 0; i < items.length; i += perRender) {
      parts.push(await this.htmlToPdf(build(items.slice(i, i + perRender)), opts))
    }
    return mergePdfBuffers(parts)
  }

  async onModuleDestroy(): Promise<void> {
    if (this.idleTimer) clearTimeout(this.idleTimer)
    await this.closeBrowser()
  }

  /** Launches the browser; overridden in tests. */
  protected async launchBrowser(): Promise<Browser> {
    let playwright: typeof import('playwright-core')
    try {
      playwright = await import('playwright-core')
    } catch (err) {
      throw new Error(`playwright-core unavailable: ${this.reason(err)}`)
    }
    const executablePath =
      process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
      process.env.CHROMIUM_PATH ||
      process.env.PUPPETEER_EXECUTABLE_PATH ||
      undefined
    return playwright.chromium.launch({
      headless: true,
      executablePath,
      args: [
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-extensions',
        '--font-render-hinting=none',
      ],
    })
  }

  private async acquire(): Promise<void> {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer)
      this.idleTimer = null
    }
    if (this.active < this.concurrency) {
      this.active++
      return
    }
    if (this.waiting.length >= this.queueMax) {
      this.logger.error(`htmlToPdf refused: queue full (${this.queueMax} waiting)`)
      throw new ServiceUnavailableException(apiMessage('print.busy'))
    }
    // The releasing job hands its slot over: `active` stays the same.
    await new Promise<void>((resolve) => this.waiting.push(resolve))
  }

  private release(): void {
    const next = this.waiting.shift()
    if (next) {
      next()
      return
    }
    this.active--
    if (this.active === 0 && this.browser) {
      this.idleTimer = setTimeout(() => {
        this.idleTimer = null
        if (this.active === 0) void this.closeBrowser()
      }, this.idleCloseMs)
      this.idleTimer.unref?.()
    }
  }

  private async getBrowser(): Promise<Browser> {
    if (this.browser?.isConnected()) return this.browser
    if (!this.launching) {
      this.launching = this.launchBrowser()
        .then((browser) => {
          browser.on('disconnected', () => {
            if (this.browser === browser) {
              this.browser = null
              this.logger.warn('Chromium disconnected; it will be relaunched on the next render')
            }
          })
          this.browser = browser
          return browser
        })
        .finally(() => {
          this.launching = null
        })
    }
    return this.launching
  }

  private async closeBrowser(): Promise<void> {
    const browser = this.browser
    this.browser = null
    try {
      await browser?.close()
    } catch {
      /* already gone */
    }
  }

  private async renderWithTimeout(html: string, opts: HtmlPdfOptions): Promise<Buffer> {
    let page: Page | null = null
    let timedOut = false
    let timer: NodeJS.Timeout | undefined
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true
        reject(new RenderTimeoutError())
      }, this.timeoutMs)
    })
    const work = (async () => {
      const browser = await this.getBrowser()
      const opened = await browser.newPage()
      if (timedOut) {
        await opened.close().catch(() => undefined)
        throw new RenderTimeoutError()
      }
      page = opened
      return this.renderOnPage(opened, html, opts)
    })()
    work.catch(() => undefined)
    try {
      const pdf = await Promise.race([work, timeout])
      this.consecutiveTimeouts = 0
      return pdf
    } catch (err) {
      if (err instanceof RenderTimeoutError) {
        this.consecutiveTimeouts++
        if (this.consecutiveTimeouts >= 2) {
          this.logger.warn('Two PDF renders timed out in a row: restarting Chromium')
          this.consecutiveTimeouts = 0
          await this.closeBrowser()
        }
      }
      throw err
    } finally {
      clearTimeout(timer)
      await (page as Page | null)?.close().catch(() => undefined)
    }
  }

  private async renderOnPage(page: Page, html: string, opts: HtmlPdfOptions): Promise<Buffer> {
    await page.setContent(html, { waitUntil: 'networkidle', timeout: this.timeoutMs })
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
  }

  private reason(err: unknown): string {
    return err instanceof Error ? err.message : String(err)
  }
}
