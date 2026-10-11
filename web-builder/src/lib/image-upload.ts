import { apiFetch } from '@/lib/api'

/** Aligné sur le catalogue ERP — JPEG/PNG/WebP, max 4 Mo après conversion. */
export const BUILDER_IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'

const ACCEPTED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const MAX_IMAGE_BYTES = 4 * 1024 * 1024

export class BuilderImageUploadError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BuilderImageUploadError'
  }
}

function assertAcceptedImage(file: File): void {
  if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
    throw new BuilderImageUploadError('Format accepté : JPEG, PNG ou WebP.')
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new BuilderImageUploadError('Image trop volumineuse (max. 4 Mo).')
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new BuilderImageUploadError('Conversion WebP impossible'))),
      type,
      quality,
    )
  })
}

/** JPEG/PNG → WebP ; WebP inchangé (même logique que le catalogue ERP). */
export async function prepareBuilderImageWebp(file: File): Promise<File> {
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
    throw new BuilderImageUploadError('Traitement image impossible.')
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
    throw new BuilderImageUploadError('Image trop volumineuse après conversion WebP (max. 4 Mo).')
  }

  const baseName = file.name.replace(/\.[^.]+$/, '') || 'builder-image'
  return new File([blob], `${baseName}.webp`, { type: 'image/webp' })
}

export type BuilderImageUploadResult = {
  url: string
  key: string
}

/** Téléverse vers S3 via `POST /storefront/product-images` — retourne le chemin proxy ERP. */
export async function uploadBuilderImageFile(
  file: File,
  onProgress?: (percent: number) => void,
): Promise<BuilderImageUploadResult> {
  onProgress?.(5)
  const webp = await prepareBuilderImageWebp(file)
  onProgress?.(35)

  const form = new FormData()
  form.append('file', webp)

  onProgress?.(55)
  const result = await apiFetch<{ url: string; key: string }>('/storefront/product-images', {
    method: 'POST',
    body: form,
  })
  onProgress?.(100)

  if (!result.url?.trim()) {
    throw new BuilderImageUploadError('Réponse serveur invalide.')
  }

  return { url: result.url, key: result.key }
}
