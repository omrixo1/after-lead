export type PdfRendererMode = 'html' | 'legacy'

/**
 * PDF_RENDERER=html (default): shared HTML templates rendered by Chromium.
 * PDF_RENDERER=legacy: previous PDFKit layouts (French only, no Chromium) — an explicit ops switch,
 * never an automatic fallback when Chromium fails.
 */
export function pdfRendererMode(): PdfRendererMode {
  return process.env.PDF_RENDERER?.trim().toLowerCase() === 'legacy' ? 'legacy' : 'html'
}
