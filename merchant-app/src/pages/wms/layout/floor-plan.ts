import type { LayoutFloorPlanMeta } from '@afterlead/shared'

export async function fileToFloorPlan(file: File): Promise<LayoutFloorPlanMeta> {
  const mime = file.type || 'image/png'
  if (mime === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    return pdfFirstPageToFloorPlan(file)
  }
  const dataUrl = await readAsDataUrl(file)
  const dims = await imageNaturalSize(dataUrl)
  return {
    src: dataUrl,
    mimeType: mime,
    opacity: 0.45,
    locked: false,
    x: 0,
    y: 0,
    metersPerPx: 0.05,
    naturalWidthPx: dims.w,
    naturalHeightPx: dims.h,
  }
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(new Error('Could not read file'))
    r.readAsDataURL(file)
  })
}

function imageNaturalSize(src: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 })
    img.onerror = () => reject(new Error('Invalid image'))
    img.src = src
  })
}

async function pdfFirstPageToFloorPlan(file: File): Promise<LayoutFloorPlanMeta> {
  const buf = await file.arrayBuffer()
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  if (pdfjs.GlobalWorkerOptions && !pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/legacy/build/pdf.worker.mjs',
      import.meta.url,
    ).toString()
  }
  const doc = await pdfjs.getDocument({ data: buf }).promise
  const page = await doc.getPage(1)
  const viewport = page.getViewport({ scale: 1.5 })
  const canvas = document.createElement('canvas')
  canvas.width = viewport.width
  canvas.height = viewport.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  await page.render({ canvasContext: ctx, viewport, canvas }).promise
  const dataUrl = canvas.toDataURL('image/png')
  return {
    src: dataUrl,
    mimeType: 'image/png',
    opacity: 0.45,
    locked: false,
    x: 0,
    y: 0,
    metersPerPx: 0.05,
    naturalWidthPx: canvas.width,
    naturalHeightPx: canvas.height,
  }
}

/** Apply scale from two image-pixel clicks and a real-world distance. */
export function calibrateMetersPerPx(
  p1: { xPx: number; yPx: number },
  p2: { xPx: number; yPx: number },
  realMeters: number,
): number {
  const px = Math.hypot(p2.xPx - p1.xPx, p2.yPx - p1.yPx)
  if (px < 1 || realMeters <= 0) return 0.05
  return realMeters / px
}
