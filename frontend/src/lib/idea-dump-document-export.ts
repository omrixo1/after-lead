import { getAuthenticatedIdeaDumpMediaSrc, revokeIdeaDumpMediaBlob } from '@/lib/idea-dump-authenticated-media'
import { extractIdeaDumpAssetId } from '@/lib/idea-dump-asset-utils'
import { resolveIdeaDumpMediaUrl } from '@/lib/idea-dump-api'
import { IDEA_NOTE_COLORS } from '@/lib/idea-dump-constants'
import { isEmptyEditorHtml, isHtmlContent, stripHtml } from '@/lib/idea-dump-html'
import {
  IDEA_DUMP_EXPORT_STYLES,
  ensureIdeaDumpExportStylesInDocument,
  injectIdeaDumpExportStyles,
  waitForIdeaDumpExportFonts,
} from '@/lib/idea-dump-export-styles'

export type IdeaDumpExportOptions = {
  authToken?: string | null
  /** HTML à jour depuis TipTap (évite un état React en retard). */
  getContent?: () => string
  /** N’exporte que le corps éditeur (pas le titre du header compose). */
  bodyOnly?: boolean
}

function resolveExportContent(content: string, options?: IdeaDumpExportOptions): string {
  const live = options?.getContent?.()?.trim()
  if (live && !isEmptyEditorHtml(live)) return live
  return content
}

export function sanitizeIdeaDumpFilename(title: string): string {
  const base = (title.trim() || 'note').replace(/[^\w\u00C0-\u024F\s-]+/gi, '').replace(/\s+/g, '-')
  return base.slice(0, 80) || 'note'
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function contentToExportHtml(content: string): string {
  const trimmed = content.trim()
  if (!trimmed) return '<p></p>'
  if (isHtmlContent(trimmed)) return trimmed
  return trimmed
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, '<br>')}</p>`)
    .join('')
}

async function blobOrUrlToDataUrl(src: string): Promise<string> {
  const res = await fetch(src)
  const blob = await res.blob()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('Lecture image impossible'))
    }
    reader.onerror = () => reject(reader.error ?? new Error('Lecture image impossible'))
    reader.readAsDataURL(blob)
  })
}

/** Remplace les URLs API protégées par des data URL pour l’export hors navigateur. */
export async function inlineIdeaDumpImagesInHtml(
  html: string,
  authToken?: string | null,
): Promise<string> {
  if (!html.includes('<img') || typeof document === 'undefined') return html

  const doc = new DOMParser().parseFromString(
    `<div id="root">${html}</div>`,
    'text/html',
  )
  const root = doc.getElementById('root') ?? doc.body
  const imgs = [...root.querySelectorAll('img')]

  await Promise.all(
    imgs.map(async (img) => {
      const src = img.getAttribute('src')?.trim()
      if (!src || src.startsWith('data:')) return

      let fetchSrc: string | null = null
      let revokeAfter = false

      try {
        if (extractIdeaDumpAssetId(src) && authToken) {
          fetchSrc = await getAuthenticatedIdeaDumpMediaSrc(src, authToken)
          revokeAfter = fetchSrc.startsWith('blob:')
        } else if (src.startsWith('/') && src.includes('/idea-dump/assets/') && authToken) {
          fetchSrc = await getAuthenticatedIdeaDumpMediaSrc(src, authToken)
          revokeAfter = fetchSrc.startsWith('blob:')
        } else if (/^https?:\/\//i.test(src)) {
          fetchSrc = src
        } else {
          fetchSrc = resolveIdeaDumpMediaUrl(src)
        }

        const dataUrl = await blobOrUrlToDataUrl(fetchSrc)
        img.setAttribute('src', dataUrl)
      } catch {
        img.remove()
      } finally {
        if (revokeAfter && fetchSrc?.startsWith('blob:')) {
          revokeIdeaDumpMediaBlob(fetchSrc)
        }
      }
    }),
  )

  return root.innerHTML
}

const IDEA_DUMP_THEME_TEXT_COLORS = new Set(
  IDEA_NOTE_COLORS.flatMap((palette) => [palette.editorText, palette.text])
    .map((value) => normalizeExportCssColor(value))
    .filter((value): value is string => Boolean(value)),
)

function normalizeExportCssColor(value: string): string | null {
  const raw = value.trim().toLowerCase()
  if (/^#[0-9a-f]{3}$/.test(raw)) {
    return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`
  }
  if (/^#[0-9a-f]{6}$/.test(raw)) return raw
  const rgb = raw.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/)
  if (!rgb) return null
  const hex = (n: string) =>
    Math.max(0, Math.min(255, Number.parseInt(n, 10)))
      .toString(16)
      .padStart(2, '0')
  return `#${hex(rgb[1])}${hex(rgb[2])}${hex(rgb[3])}`
}

function removeThemeTintFromInlineStyle(style: string): string | null {
  const kept: string[] = []
  for (const chunk of style.split(';')) {
    const piece = chunk.trim()
    if (!piece) continue
    const colon = piece.indexOf(':')
    if (colon === -1) {
      kept.push(piece)
      continue
    }
    const prop = piece.slice(0, colon).trim().toLowerCase()
    const val = piece.slice(colon + 1).trim()
    if (prop === 'color') {
      const normalized = normalizeExportCssColor(val)
      if (normalized && IDEA_DUMP_THEME_TEXT_COLORS.has(normalized)) continue
    }
    kept.push(piece)
  }
  return kept.length > 0 ? kept.join('; ') : null
}

/** Retire les teintes liées à l’indicateur couleur de la note (pas les couleurs choisies dans l’éditeur). */
export function stripNoteThemeTintFromExportHtml(html: string): string {
  if (!html || typeof document === 'undefined') return html

  const doc = new DOMParser().parseFromString(`<div id="root">${html}</div>`, 'text/html')
  const root = doc.getElementById('root') ?? doc.body

  for (const el of root.querySelectorAll<HTMLElement>('[style]')) {
    const next = removeThemeTintFromInlineStyle(el.getAttribute('style') ?? '')
    if (next) el.setAttribute('style', next)
    else el.removeAttribute('style')
  }

  return root.innerHTML
}

async function prepareExportBody(content: string, options?: IdeaDumpExportOptions): Promise<string> {
  const resolved = resolveExportContent(content, options)
  const html = stripNoteThemeTintFromExportHtml(contentToExportHtml(resolved))
  return inlineIdeaDumpImagesInHtml(html, options?.authToken)
}

async function waitForNextPaint(): Promise<void> {
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  })
}

/**
 * Monte le contenu hors écran mais peint (opacity 1) pour html2canvas / jsPDF.
 */
function mountExportCaptureRoot(
  title: string,
  bodyHtml: string,
  bodyOnly?: boolean,
): HTMLDivElement {
  ensureIdeaDumpExportStylesInDocument()

  const shell = document.createElement('div')
  shell.setAttribute('data-idea-dump-export-capture', 'true')
  shell.style.cssText = [
    'position: fixed',
    'left: -12000px',
    'top: 0',
    'width: 800px',
    'z-index: 2147483647',
    'pointer-events: none',
    'opacity: 1',
    'visibility: visible',
  ].join(';')

  const root = createExportDomNode(title, bodyHtml, bodyOnly)
  shell.appendChild(root)
  document.body.appendChild(shell)
  return shell
}

async function renderExportRootToPdf(root: HTMLElement, filename: string): Promise<void> {
  const html2canvas = (await import('html2canvas')).default
  const { jsPDF } = await import('jspdf')

  await waitForNextPaint()
  await waitForIdeaDumpExportFonts()
  await waitForImagesIn(root)

  const canvas = await html2canvas(root, {
    scale: 2,
    useCORS: true,
    logging: false,
    backgroundColor: '#ffffff',
    width: 800,
    windowWidth: 800,
  })

  if (canvas.width < 2 || canvas.height < 2) {
    throw new Error('Export vide : contenu non rendu')
  }

  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' })
  const pageWidth = pdf.internal.pageSize.getWidth()
  const pageHeight = pdf.internal.pageSize.getHeight()
  const margin = 12
  const contentWidth = pageWidth - margin * 2
  const imgHeight = (canvas.height * contentWidth) / canvas.width
  const imgData = canvas.toDataURL('image/jpeg', 0.92)

  let heightLeft = imgHeight
  let position = margin

  pdf.addImage(imgData, 'JPEG', margin, position, contentWidth, imgHeight)
  heightLeft -= pageHeight - margin * 2

  while (heightLeft > 0) {
    position = margin - (imgHeight - heightLeft)
    pdf.addPage()
    pdf.addImage(imgData, 'JPEG', margin, position, contentWidth, imgHeight)
    heightLeft -= pageHeight - margin * 2
  }

  pdf.save(filename)
}

function waitForImagesIn(root: HTMLElement): Promise<void> {
  const imgs = [...root.querySelectorAll('img')]
  if (!imgs.length) return Promise.resolve()
  return Promise.all(
    imgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete && img.naturalWidth > 0) {
            resolve()
            return
          }
          const done = () => resolve()
          img.addEventListener('load', done, { once: true })
          img.addEventListener('error', done, { once: true })
        }),
    ),
  ).then(() => undefined)
}

/** Nœud DOM pour jsPDF / html2canvas (pas un document HTML complet). */
function createExportDomNode(
  title: string,
  bodyHtml: string,
  bodyOnly?: boolean,
): HTMLDivElement {
  const root = document.createElement('div')
  root.className = 'idea-dump-export-root'
  root.style.width = '800px'

  const body = document.createElement('div')
  body.className = 'idea-dump-export-body idea-dump-prose'
  body.innerHTML = bodyHtml

  if (bodyOnly) {
    root.append(body)
    return root
  }

  const h1 = document.createElement('h1')
  h1.className = 'idea-dump-export-title'
  h1.textContent = title.trim() || 'Sans titre'

  root.append(h1, body)
  return root
}

function wrapExportDocumentHtml(
  bodyHtml: string,
  opts: { pageTitle: string; bodyOnly?: boolean },
): string {
  const safeTitle = escapeHtml(opts.pageTitle)
  const titleBlock = opts.bodyOnly
    ? ''
    : `    <h1 class="idea-dump-export-title">${safeTitle}</h1>\n`
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <style>${IDEA_DUMP_EXPORT_STYLES}</style>
</head>
<body>
  <div class="idea-dump-export-root">
${titleBlock}    <div class="idea-dump-export-body idea-dump-prose">${bodyHtml}</div>
  </div>
</body>
</html>`
}

export function buildIdeaDumpExportHtml(title: string, content: string): string {
  const bodyHtml = stripNoteThemeTintFromExportHtml(contentToExportHtml(content))
  return wrapExportDocumentHtml(bodyHtml, {
    pageTitle: title.trim() || 'Sans titre',
  })
}

async function buildPreparedExportHtml(
  title: string,
  content: string,
  options?: IdeaDumpExportOptions,
): Promise<string> {
  const bodyHtml = await prepareExportBody(content, options)
  return wrapExportDocumentHtml(bodyHtml, {
    pageTitle: title.trim() || 'Sans titre',
    bodyOnly: options?.bodyOnly,
  })
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export async function printIdeaDumpNote(
  title: string,
  content: string,
  options?: IdeaDumpExportOptions,
) {
  const html = await buildPreparedExportHtml(title, content, options)
  const frame = document.createElement('iframe')
  frame.style.position = 'fixed'
  frame.style.right = '0'
  frame.style.bottom = '0'
  frame.style.width = '0'
  frame.style.height = '0'
  frame.style.border = 'none'
  document.body.appendChild(frame)
  const doc = frame.contentDocument ?? frame.contentWindow?.document
  if (!doc) {
    frame.remove()
    throw new Error('Impression indisponible')
  }
  doc.open()
  doc.write(html)
  doc.close()

  injectIdeaDumpExportStyles(doc)

  const frameBody = doc.body
  if (frameBody) {
    await waitForIdeaDumpExportFonts()
    await waitForImagesIn(frameBody)
  }

  frame.contentWindow?.focus()
  frame.contentWindow?.print()
  window.setTimeout(() => frame.remove(), 1000)
}

export async function downloadIdeaDumpNotePdf(
  title: string,
  content: string,
  options?: IdeaDumpExportOptions,
) {
  const filename = `${sanitizeIdeaDumpFilename(title)}.pdf`
  const bodyHtml = await prepareExportBody(content, options)
  const shell = mountExportCaptureRoot(title, bodyHtml, options?.bodyOnly)
  const root = shell.firstElementChild as HTMLElement

  try {
    await renderExportRootToPdf(root, filename)
  } finally {
    shell.remove()
  }
}

export async function downloadIdeaDumpNoteDocx(
  title: string,
  content: string,
  options?: IdeaDumpExportOptions,
) {
  const HTMLtoDOCX = (await import('html-to-docx')).default
  const filename = `${sanitizeIdeaDumpFilename(title)}.docx`
  const bodyHtml = await prepareExportBody(content, options)
  const bodyOnly = options?.bodyOnly
  if (!bodyHtml.trim() && !bodyOnly && !title.trim()) {
    throw new Error('Rien à exporter')
  }
  const documentHtml = wrapExportDocumentHtml(bodyHtml, {
    pageTitle: title.trim() || 'Sans titre',
    bodyOnly,
  })

  const buffer = await HTMLtoDOCX(documentHtml, null, {
    title: title.trim() || 'Note',
    font: 'Arial',
    fontSize: 22,
    table: { row: { cantSplit: true } },
  })

  const blob = new Blob([buffer as BlobPart], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  })

  if (blob.size === 0) {
    throw new Error('Export Word vide')
  }
  downloadBlob(blob, filename)
}

/** Compatibilité Word (.doc = HTML encapsulé). */
export async function downloadIdeaDumpNoteDoc(
  title: string,
  content: string,
  options?: IdeaDumpExportOptions,
) {
  const filename = `${sanitizeIdeaDumpFilename(title)}.doc`
  const html = await buildPreparedExportHtml(title, content, options)
  const blob = new Blob(['\ufeff', html], { type: 'application/msword' })
  downloadBlob(blob, filename)
}

export function canExportIdeaDumpNote(
  title: string,
  content: string,
  options?: Pick<IdeaDumpExportOptions, 'getContent' | 'bodyOnly'>,
): boolean {
  const body = resolveExportContent(content, options)
  if (options?.bodyOnly) {
    return Boolean(stripHtml(body).trim() || body.trim())
  }
  return Boolean(title.trim() || stripHtml(body).trim() || body.trim())
}
