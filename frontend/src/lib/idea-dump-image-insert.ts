import type { Editor } from '@tiptap/react'

import { primeIdeaDumpMediaDataUrl } from '@/lib/idea-dump-authenticated-media'
import { resolveIdeaDumpMediaUrl } from '@/lib/idea-dump-api'

const MAX_IMAGE_BYTES = 4 * 1024 * 1024
const MAX_DIMENSION = 1280
const DEFAULT_DISPLAY_WIDTH = 720

export type PreparedEditorImage = {
  src: string
  alt: string
  width: number
  height: number
}

export function readImageFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Fichier non pris en charge'))
      return
    }
    if (file.size > MAX_IMAGE_BYTES) {
      reject(new Error('Image trop volumineuse (max. 4 Mo)'))
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('Lecture impossible'))
    }
    reader.onerror = () => reject(reader.error ?? new Error('Lecture impossible'))
    reader.readAsDataURL(file)
  })
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('Lecture impossible'))
    }
    reader.onerror = () => reject(reader.error ?? new Error('Lecture impossible'))
    reader.readAsDataURL(blob)
  })
}

/** Réduit et compresse l’image pour éviter de bloquer l’éditeur / le stockage local. */
export async function prepareImageFileForEditor(file: File): Promise<PreparedEditorImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Fichier non pris en charge')
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('Image trop volumineuse (max. 4 Mo)')
  }

  const bitmap = await createImageBitmap(file)
  let width = bitmap.width
  let height = bitmap.height
  const scale = Math.min(1, MAX_DIMENSION / Math.max(width, height, 1))
  width = Math.max(1, Math.round(width * scale))
  height = Math.max(1, Math.round(height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close()
    throw new Error('Traitement impossible')
  }
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
  let quality = mime === 'image/jpeg' ? 0.88 : undefined

  let blob = await canvasToBlob(canvas, mime, quality)
  if (mime === 'image/jpeg') {
    while (blob.size > MAX_IMAGE_BYTES && quality && quality > 0.45) {
      quality -= 0.1
      blob = await canvasToBlob(canvas, mime, quality)
    }
  }

  if (blob.size > MAX_IMAGE_BYTES) {
    throw new Error('Image trop volumineuse après compression')
  }

  const src = await blobToDataUrl(blob)
  const displayWidth = Math.min(width, DEFAULT_DISPLAY_WIDTH)
  const displayHeight = Math.max(1, Math.round(displayWidth * (height / width)))

  return {
    src,
    alt: file.name,
    width: displayWidth,
    height: displayHeight,
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Compression impossible'))),
      type,
      quality,
    )
  })
}

export function insertImageInEditor(
  editor: Editor,
  src: string,
  alt?: string,
  width?: number,
  height?: number,
) {
  editor
    .chain()
    .focus()
    .setImage({
      src,
      alt: alt ?? '',
      ...(width ? { width } : {}),
      ...(height ? { height } : {}),
    })
    .run()
}

export type InsertImageFileOptions = {
  /** Téléverse S3 via API ; sinon data URL locale. */
  upload?: (file: File) => Promise<string>
}

function replaceImageSrcInEditor(editor: Editor, fromSrc: string, toSrc: string) {
  const { state } = editor
  let tr = state.tr
  let changed = false
  state.doc.descendants((node, pos) => {
    if (node.type.name === 'image' && node.attrs.src === fromSrc) {
      tr = tr.setNodeMarkup(pos, undefined, { ...node.attrs, src: toSrc })
      changed = true
    }
  })
  if (changed) editor.view.dispatch(tr)
}

export async function insertImageFileInEditor(
  editor: Editor,
  file: File,
  options?: InsertImageFileOptions,
) {
  const prepared = await prepareImageFileForEditor(file)
  insertImageInEditor(editor, prepared.src, prepared.alt, prepared.width, prepared.height)

  if (!options?.upload) return

  void options
    .upload(file)
    .then((apiUrl) => {
      const resolved = resolveIdeaDumpMediaUrl(apiUrl)
      primeIdeaDumpMediaDataUrl(resolved, prepared.src)
      replaceImageSrcInEditor(editor, prepared.src, resolved)
    })
    .catch(() => {})
}

export function pickImageFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.multiple = true
    input.onchange = () => {
      resolve(Array.from(input.files ?? []))
      input.remove()
    }
    input.click()
  })
}
