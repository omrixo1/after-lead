import { deriveAutoTitleFromContent, isHtmlContent, stripHtml } from '@/lib/idea-dump-html'

const MAX_IMPORT_BYTES = 15 * 1024 * 1024

const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const DOC_MIME = 'application/msword'

export type IdeaDumpImportedDocument = {
  title: string
  html: string
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/** Nettoie le HTML importé pour TipTap. */
export function normalizeImportedDocumentHtml(html: string): string {
  const trimmed = html.trim()
  if (!trimmed) return '<p></p>'

  if (typeof document === 'undefined') return trimmed

  const doc = new DOMParser().parseFromString(trimmed, 'text/html')
  doc.querySelectorAll('script, style, iframe, object, link[rel="stylesheet"]').forEach((el) => el.remove())

  doc.querySelectorAll('img').forEach((img) => {
    img.classList.add('idea-dump-editor-image')
    if (!img.getAttribute('width')) img.removeAttribute('height')
  })

  doc.querySelectorAll('table').forEach((table) => {
    table.classList.add('idea-dump-editor-table')
  })

  const body = doc.body.innerHTML.trim()
  return body || '<p></p>'
}

function deriveTitleFromHtml(html: string, fallback: string): string {
  if (typeof document === 'undefined') {
    const plain = stripHtml(html)
    return plain.split('\n')[0]?.slice(0, 120) || fallback
  }
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const h1 = doc.querySelector('h1')?.textContent?.trim()
  if (h1) return h1.slice(0, 120)
  const derived = deriveAutoTitleFromContent(html)
  if (derived) return derived
  const plain = (doc.body.textContent ?? '').trim()
  if (plain) return plain.slice(0, 120)
  return fallback
}

let mammothModulePromise: Promise<typeof import('mammoth')> | null = null
let pdfModulePromise: Promise<typeof import('pdfjs-dist')> | null = null
let pdfWorkerConfigured = false

function loadMammoth() {
  mammothModulePromise ??= import('mammoth')
  return mammothModulePromise
}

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

/** Précharge mammoth + pdf.js (vue dossier, premier import). */
export function prefetchIdeaDumpDocumentImport(): void {
  void loadMammoth()
  void loadPdfJs()
}

async function importDocx(arrayBuffer: ArrayBuffer): Promise<string> {
  const mammoth = await loadMammoth()
  const result = await mammoth.convertToHtml({ arrayBuffer })
  return result.value
}

async function importPdf(arrayBuffer: ArrayBuffer): Promise<string> {
  const pdfjs = await loadPdfJs()

  const pdf = await pdfjs.getDocument({ data: arrayBuffer }).promise
  const parts: string[] = []

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    const page = await pdf.getPage(pageNum)
    const textContent = await page.getTextContent()
    const line = textContent.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (line) parts.push(`<p>${escapeHtml(line)}</p>`)
  }

  return parts.join('') || '<p></p>'
}

function isDocx(file: File): boolean {
  return (
    file.name.toLowerCase().endsWith('.docx') ||
    file.type === DOCX_MIME ||
    file.type === 'application/vnd.ms-word.document.macroEnabled.12'
  )
}

function isDoc(file: File): boolean {
  return file.name.toLowerCase().endsWith('.doc') || file.type === DOC_MIME
}

function isPdf(file: File): boolean {
  return file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf'
}

export function isImportableIdeaDumpDocument(file: File): boolean {
  return isPdf(file) || isDocx(file) || isDoc(file)
}

export function filterImportableIdeaDumpDocuments(files: Iterable<File>): File[] {
  const seen = new Set<string>()
  const out: File[] = []
  for (const file of files) {
    if (!isImportableIdeaDumpDocument(file)) continue
    const key = `${file.name}:${file.size}:${file.lastModified}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(file)
  }
  return out
}

export function ideaDumpDocumentAccept(): string {
  return '.pdf,.doc,.docx,application/pdf,application/msword,' + DOCX_MIME
}

export async function importIdeaDumpDocument(file: File): Promise<IdeaDumpImportedDocument> {
  if (file.size > MAX_IMPORT_BYTES) {
    throw new Error('Fichier trop volumineux (max. 15 Mo)')
  }

  const name = file.name.replace(/\.[^.]+$/, '') || 'Document importé'
  const buffer = await file.arrayBuffer()
  let rawHtml: string

  if (isPdf(file)) {
    rawHtml = await importPdf(buffer)
  } else if (isDocx(file) || isDoc(file)) {
    rawHtml = await importDocx(buffer)
  } else {
    throw new Error('Format non pris en charge. Utilisez PDF, .doc ou .docx.')
  }

  const html = normalizeImportedDocumentHtml(rawHtml)
  const title = deriveTitleFromHtml(html, name)

  if (!isHtmlContent(html) && !stripHtml(html).trim()) {
    throw new Error('Le document ne contient pas de texte exploitable.')
  }

  return { title, html }
}
