import { dashboardFetch } from '@/dashboard/lib/dashboard-fetch'

const ACCEPTED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const MAX_IMAGE_BYTES = 4 * 1024 * 1024

export const PRODUCT_IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'

function assertAcceptedImage(file: File): void {
  if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
    throw new Error('Format accepté : JPEG, PNG ou WebP.')
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('Image trop volumineuse (max. 4 Mo).')
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Conversion WebP impossible'))),
      type,
      quality,
    )
  })
}

/** JPEG/PNG → WebP ; WebP inchangé. */
export async function prepareProductImageWebp(file: File): Promise<File> {
  assertAcceptedImage(file)
  if (file.type === 'image/webp') {
    return file
  }

  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close()
    throw new Error('Traitement image impossible.')
  }
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()

  let quality = 0.86
  let blob = await canvasToBlob(canvas, 'image/webp', quality)
  while (blob.size > MAX_IMAGE_BYTES && quality > 0.45) {
    quality -= 0.08
    blob = await canvasToBlob(canvas, 'image/webp', quality)
  }
  if (blob.size > MAX_IMAGE_BYTES) {
    throw new Error('Image trop volumineuse après conversion WebP (max. 4 Mo).')
  }

  const baseName = file.name.replace(/\.[^.]+$/, '') || 'product-image'
  return new File([blob], `${baseName}.webp`, { type: 'image/webp' })
}

export async function uploadProductImageFile(file: File): Promise<string> {
  const webp = await prepareProductImageWebp(file)
  const form = new FormData()
  form.append('file', webp)
  const result = await dashboardFetch<{ url: string }>('/storefront/product-images', {
    method: 'POST',
    body: form,
  })
  return result.url
}

export async function uploadProductImageFiles(files: FileList | File[]): Promise<string[]> {
  const list = Array.from(files)
  const urls: string[] = []
  for (const file of list) {
    urls.push(await uploadProductImageFile(file))
  }
  return urls
}

/** @deprecated Préférer uploadProductImageFiles (S3 WebP). */
export function readProductImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    assertAcceptedImage(file)
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('Lecture impossible'))
    }
    reader.onerror = () => reject(reader.error ?? new Error('Lecture impossible'))
    reader.readAsDataURL(file)
  })
}

/** @deprecated Préférer uploadProductImageFiles (S3 WebP). */
export async function readProductImageFiles(files: FileList | File[]): Promise<string[]> {
  const list = Array.from(files)
  return Promise.all(list.map((file) => readProductImageFile(file)))
}
