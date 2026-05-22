let pdfModulePromise: Promise<typeof import('pdfjs-dist')> | null = null
let pdfWorkerConfigured = false

const thumbCache = new Map<string, string>()
const inFlight = new Map<string, Promise<string>>()

async function loadPdfJs() {
  pdfModulePromise ??= import('pdfjs-dist')
  const pdfjs = await pdfModulePromise
  if (!pdfWorkerConfigured) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url,
    ).href
    pdfWorkerConfigured = true
  }
  return pdfjs
}

export function peekDrivePdfThumbnail(fileId: string): string | null {
  return thumbCache.get(fileId) ?? null
}

export async function renderDrivePdfThumbnail(
  fileId: string,
  blobUrl: string,
): Promise<string> {
  const cached = thumbCache.get(fileId)
  if (cached) return cached

  const pending = inFlight.get(fileId)
  if (pending) return pending

  const task = (async () => {
    const pdfjs = await loadPdfJs()
    const res = await fetch(blobUrl)
    const data = await res.arrayBuffer()
    const pdf = await pdfjs.getDocument({ data }).promise
    const page = await pdf.getPage(1)
    const base = page.getViewport({ scale: 1 })
    const scale = 280 / base.width
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.floor(viewport.width)
    canvas.height = Math.floor(viewport.height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas indisponible')
    await page.render({ canvas, canvasContext: ctx, viewport }).promise
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82)
    thumbCache.set(fileId, dataUrl)
    return dataUrl
  })()

  inFlight.set(fileId, task)
  try {
    return await task
  } catch (e) {
    inFlight.delete(fileId)
    throw e
  } finally {
    if (inFlight.get(fileId) === task) inFlight.delete(fileId)
  }
}
