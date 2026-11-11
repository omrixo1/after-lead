import { EventEmitter } from 'node:events'

import { BadRequestException, HttpException, Logger, ServiceUnavailableException } from '@nestjs/common'
import { PDFDocument } from 'pdf-lib'
import type { Browser } from 'playwright-core'

import { HtmlPdfService } from './html-pdf.service'

/** Fake Chromium: `pdf()` resolves when the test releases it (or hangs / crashes on demand). */
class FakeBrowser extends EventEmitter {
  connected = true
  openPages = 0
  maxOpenPages = 0
  pdfMode: 'ok' | 'hang' | 'crash' = 'ok'
  private readonly pending: Array<() => void> = []

  isConnected() {
    return this.connected
  }

  async newPage() {
    this.openPages++
    this.maxOpenPages = Math.max(this.maxOpenPages, this.openPages)
    let closed = false
    return {
      setContent: async () => undefined,
      evaluate: async () => undefined,
      pdf: () => {
        if (this.pdfMode === 'hang') return new Promise<Buffer>(() => undefined)
        if (this.pdfMode === 'crash') {
          this.crash()
          return Promise.reject(new Error('Target page, context or browser has been closed'))
        }
        return new Promise<Buffer>((resolve) => this.pending.push(() => resolve(Buffer.from('%PDF-1.7'))))
      },
      close: async () => {
        if (!closed) this.openPages--
        closed = true
      },
    }
  }

  releaseAll() {
    for (const done of this.pending.splice(0)) done()
  }

  crash() {
    this.connected = false
    this.emit('disconnected')
  }

  async close() {
    this.crash()
  }
}

class TestHtmlPdfService extends HtmlPdfService {
  readonly browsers: FakeBrowser[] = []
  /** pdf() behaviour of each launched browser, in launch order (then 'ok'). */
  launchModes: Array<FakeBrowser['pdfMode']> = []
  /** Launches that fail before a browser exists (Chromium missing / cannot start). */
  launchFailures = 0

  protected override async launchBrowser(): Promise<Browser> {
    if (this.launchFailures > 0) {
      this.launchFailures--
      throw new Error('spawn /usr/bin/chromium ENOENT')
    }
    const b = new FakeBrowser()
    b.pdfMode = this.launchModes.shift() ?? 'ok'
    this.browsers.push(b)
    return b as unknown as Browser
  }
}

const flush = () => new Promise((r) => setImmediate(r))

/** The user-facing message code of a rejected render. */
async function rejection(p: Promise<unknown>): Promise<{ type: unknown; messageCode: unknown }> {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  )
  expect(err).toBeInstanceOf(HttpException)
  const body = (err as HttpException).getResponse() as { messageCode?: unknown }
  return { type: (err as HttpException).constructor, messageCode: body.messageCode }
}

describe('HtmlPdfService', () => {
  const saved = { ...process.env }

  afterEach(() => {
    process.env = { ...saved }
  })

  it('refuse si PRINT_PDF_DISABLED=1', async () => {
    process.env.PRINT_PDF_DISABLED = '1'
    const svc = new HtmlPdfService()
    expect(svc.isAvailable()).toBe(false)
    expect(await rejection(svc.htmlToPdf('<html><body>x</body></html>'))).toEqual({
      type: ServiceUnavailableException,
      messageCode: 'print.unavailable',
    })
  })

  it('refuse un HTML vide', async () => {
    delete process.env.PRINT_PDF_DISABLED
    const svc = new HtmlPdfService()
    expect(await rejection(svc.htmlToPdf('   '))).toEqual({
      type: BadRequestException,
      messageCode: 'print.emptyDocument',
    })
  })

  it('one shared browser, at most 2 pages at once, the rest queued', async () => {
    delete process.env.PRINT_PDF_DISABLED
    const svc = new TestHtmlPdfService()
    const jobs = Array.from({ length: 5 }, () => svc.htmlToPdf('<p>x</p>'))
    for (let i = 0; i < 10; i++) {
      await flush()
      svc.browsers[0]?.releaseAll()
    }
    const pdfs = await Promise.all(jobs)
    expect(pdfs.every((p) => p.toString().startsWith('%PDF'))).toBe(true)
    expect(svc.browsers).toHaveLength(1)
    expect(svc.browsers[0]!.maxOpenPages).toBe(2)
    expect(svc.browsers[0]!.openPages).toBe(0)
    await svc.onModuleDestroy()
  })

  it('rejects new jobs when the queue is full', async () => {
    delete process.env.PRINT_PDF_DISABLED
    process.env.PRINT_PDF_CONCURRENCY = '1'
    process.env.PRINT_PDF_QUEUE_MAX = '1'
    const svc = new TestHtmlPdfService()
    const first = svc.htmlToPdf('<p>1</p>')
    const second = svc.htmlToPdf('<p>2</p>')
    expect(await rejection(svc.htmlToPdf('<p>3</p>'))).toEqual({
      type: ServiceUnavailableException,
      messageCode: 'print.busy',
    })
    for (let i = 0; i < 10; i++) {
      await flush()
      svc.browsers[0]?.releaseAll()
    }
    await expect(Promise.all([first, second])).resolves.toHaveLength(2)
    await svc.onModuleDestroy()
  })

  it('times out a stuck render, closes its page, restarts Chromium after two timeouts', async () => {
    delete process.env.PRINT_PDF_DISABLED
    process.env.PRINT_PDF_RENDER_TIMEOUT_MS = '30'
    const svc = new TestHtmlPdfService()
    svc.launchModes = ['hang']
    const logged = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined)
    expect((await rejection(svc.htmlToPdf('<p>x</p>'))).messageCode).toBe('print.unavailable')
    expect(logged).toHaveBeenCalledWith('htmlToPdf failed: timeout 30 ms')
    expect(svc.browsers[0]!.openPages).toBe(0)
    expect(svc.browsers[0]!.isConnected()).toBe(true)
    expect((await rejection(svc.htmlToPdf('<p>x</p>'))).messageCode).toBe('print.unavailable')
    logged.mockRestore()
    expect(svc.browsers[0]!.isConnected()).toBe(false)
    const next = svc.htmlToPdf('<p>x</p>')
    await flush()
    svc.browsers[1]!.releaseAll()
    await expect(next).resolves.toBeInstanceOf(Buffer)
    expect(svc.browsers).toHaveLength(2)
    await svc.onModuleDestroy()
  })

  it('Chromium cannot start: logged, clear 503 for the user, next print tries again', async () => {
    delete process.env.PRINT_PDF_DISABLED
    const svc = new TestHtmlPdfService()
    svc.launchFailures = 2
    const logged = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined)
    expect(await rejection(svc.htmlToPdf('<p>x</p>'))).toEqual({
      type: ServiceUnavailableException,
      messageCode: 'print.unavailable',
    })
    expect(logged).toHaveBeenCalledWith(expect.stringContaining('ENOENT'))
    logged.mockRestore()
    const next = svc.htmlToPdf('<p>x</p>')
    for (let i = 0; i < 10; i++) {
      await flush()
      svc.browsers[0]?.releaseAll()
    }
    await expect(next).resolves.toBeInstanceOf(Buffer)
    expect(svc.stats()).toMatchObject({ browserRunning: true, active: 0, queued: 0 })
    await svc.onModuleDestroy()
  })

  it('relaunches Chromium after a crash and retries the interrupted job once', async () => {
    delete process.env.PRINT_PDF_DISABLED
    const svc = new TestHtmlPdfService()
    svc.launchModes = ['crash']
    const job = svc.htmlToPdf('<p>x</p>')
    for (let i = 0; i < 10; i++) {
      await flush()
      svc.browsers[1]?.releaseAll()
    }
    await expect(job).resolves.toBeInstanceOf(Buffer)
    expect(svc.browsers).toHaveLength(2)
    expect(svc.browsers[0]!.isConnected()).toBe(false)
    await svc.onModuleDestroy()
  })

  it('closes the browser after the idle delay', async () => {
    delete process.env.PRINT_PDF_DISABLED
    process.env.PRINT_PDF_IDLE_CLOSE_MS = '20'
    const svc = new TestHtmlPdfService()
    const job = svc.htmlToPdf('<p>x</p>')
    await flush()
    svc.browsers[0]!.releaseAll()
    await job
    expect(svc.browsers[0]!.isConnected()).toBe(true)
    await new Promise((r) => setTimeout(r, 60))
    expect(svc.browsers[0]!.isConnected()).toBe(false)
  })

  it('htmlToPdfChunked: renders perRender items at a time and merges the pages in order', async () => {
    class OnePagePerRender extends HtmlPdfService {
      readonly htmls: string[] = []
      override async htmlToPdf(html: string): Promise<Buffer> {
        this.htmls.push(html)
        const doc = await PDFDocument.create()
        doc.addPage([100, 100 + this.htmls.length])
        return Buffer.from(await doc.save())
      }
    }
    const svc = new OnePagePerRender()
    const pdf = await svc.htmlToPdfChunked(['a', 'b', 'c', 'd', 'e'], 2, (chunk) => chunk.join(','))
    expect(svc.htmls).toEqual(['a,b', 'c,d', 'e'])
    const merged = await PDFDocument.load(pdf)
    expect(merged.getPages().map((p) => p.getHeight())).toEqual([101, 102, 103])

    const single = new OnePagePerRender()
    await single.htmlToPdfChunked(['a', 'b'], 2, (chunk) => chunk.join(','))
    expect(single.htmls).toEqual(['a,b'])
  })
})
