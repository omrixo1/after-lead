import { getAppLocale, translate, type MessageKey } from '@/lib/i18n'
import {
  buildLabelsPrintHtml,
  buildManifestPrintHtml,
  buildPickingPrintHtml,
} from './build-print-html'
import type {
  PrintLabelsPayload,
  PrintManifestPayload,
  PrintPickingPayload,
} from './types'

const tr = (key: MessageKey, vars?: Record<string, string | number>) => translate(getAppLocale(), key, vars)

const IFRAME_ID = 'erp-print-iframe'
const TOAST_ID = 'erp-print-toast'
const PROGRESS_ID = 'erp-print-progress'
const FONT_WAIT_MS = 2_500
const IMG_WAIT_MS = 5_000
const CLEANUP_MS = 60_000
/** Max labels (or lot sheets) per print document. */
export const PRINT_BATCH_SIZE = 200

export type PrintJobResult = {
  /** Dialogue d’impression bien déclenché (afterprint ou print() retourné). */
  printed: boolean
  /** Nombre d’unités (labels / pages) dans le job. */
  count: number
  /** Utilisateur a ouvert l’aperçu à la place. */
  openedPreview?: boolean
  error?: string
}

export type PrintDocumentKind = 'labels' | 'picking' | 'manifest' | 'lot' | 'generic'

function debugLog(...args: unknown[]) {
  if (import.meta.env.DEV) console.debug('print:', ...args)
}

function showToast(message: string, ms = 5_000) {
  document.getElementById(TOAST_ID)?.remove()
  const el = document.createElement('div')
  el.id = TOAST_ID
  el.setAttribute('role', 'status')
  el.textContent = message
  el.style.cssText = [
    'position:fixed',
    'top:1rem',
    'left:50%',
    'transform:translateX(-50%)',
    'z-index:2147483647',
    'max-width:min(92vw,28rem)',
    'padding:0.65rem 1rem',
    'border-radius:0.75rem',
    'background:#1c1917',
    'color:#fafaf9',
    'font:600 13px/1.35 system-ui,sans-serif',
    'box-shadow:0 8px 24px rgba(0,0,0,.25)',
    'pointer-events:none',
  ].join(';')
  document.body.appendChild(el)
  window.setTimeout(() => el.remove(), ms)
}

function showProgress(text: string) {
  let el = document.getElementById(PROGRESS_ID) as HTMLDivElement | null
  if (!el) {
    el = document.createElement('div')
    el.id = PROGRESS_ID
    el.setAttribute('role', 'status')
    el.style.cssText = [
      'position:fixed',
      'inset:0',
      'z-index:2147483646',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'background:rgba(15,15,15,.35)',
      'backdrop-filter:blur(2px)',
    ].join(';')
    const card = document.createElement('div')
    card.dataset.role = 'card'
    card.style.cssText = [
      'background:#fff',
      'color:#111',
      'padding:1rem 1.25rem',
      'border-radius:0.85rem',
      'font:600 14px/1.4 system-ui,sans-serif',
      'box-shadow:0 12px 40px rgba(0,0,0,.2)',
      'min-width:14rem',
      'text-align:center',
    ].join(';')
    el.appendChild(card)
    document.body.appendChild(el)
  }
  const card = el.querySelector('[data-role="card"]')
  if (card) card.textContent = text
}

function hideProgress() {
  document.getElementById(PROGRESS_ID)?.remove()
}

/** Compte les pages d’un document d’impression (labels / feuilles lot). */
export function countPrintPages(
  html: string,
  selector = '.label, .sheet, article.label, section.sheet',
): number {
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    return doc.querySelectorAll(selector).length
  } catch {
    const re = /class=["'][^"']*\b(label|sheet)\b/g
    return (html.match(re) || []).length
  }
}

/** Iframe hors écran — jamais display:none (Safari charge mal sinon). */
export function getOrCreatePrintIframe(): HTMLIFrameElement {
  let iframe = document.getElementById(IFRAME_ID) as HTMLIFrameElement | null
  if (!iframe) {
    iframe = document.createElement('iframe')
    iframe.id = IFRAME_ID
    iframe.setAttribute('aria-hidden', 'true')
    iframe.setAttribute('title', tr('shippingUi.print.frameTitle'))
    iframe.style.cssText =
      'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none;'
    document.body.appendChild(iframe)
  }
  return iframe
}

export function cleanupPrintIframe() {
  const iframe = document.getElementById(IFRAME_ID) as HTMLIFrameElement | null
  if (!iframe) return
  try {
    iframe.srcdoc = '<!DOCTYPE html><html><head></head><body></body></html>'
  } catch {
    /* ignore */
  }
  iframe.remove()
  debugLog('cleanup')
}

function loadSrcdoc(iframe: HTMLIFrameElement, html: string): Promise<void> {
  return new Promise((resolve, reject) => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      iframe.removeEventListener('load', onLoad)
      resolve()
    }
    const onLoad = () => finish()
    iframe.addEventListener('load', onLoad)
    try {
      iframe.srcdoc = html
    } catch (err) {
      iframe.removeEventListener('load', onLoad)
      reject(err)
      return
    }
    // Certains moteurs déclenchent load de façon sync / déjà complete
    window.setTimeout(() => {
      try {
        if (iframe.contentDocument?.readyState === 'complete') finish()
      } catch {
        finish()
      }
    }, 0)
  })
}

async function waitFonts(doc: Document): Promise<void> {
  const fontsReady = doc.fonts?.ready
  if (!fontsReady) return
  await Promise.race([
    fontsReady.catch(() => undefined),
    new Promise<void>((r) => window.setTimeout(r, FONT_WAIT_MS)),
  ])
}

async function waitImages(doc: Document): Promise<void> {
  const imgs = Array.from(doc.images || [])
  if (!imgs.length) return
  await Promise.race([
    Promise.all(
      imgs.map((img) => {
        if (img.complete && img.naturalWidth > 0) return Promise.resolve()
        if (typeof img.decode === 'function') {
          return img.decode().catch(() => undefined)
        }
        return new Promise<void>((resolve) => {
          img.addEventListener('load', () => resolve(), { once: true })
          img.addEventListener('error', () => resolve(), { once: true })
        })
      }),
    ),
    new Promise<void>((r) => window.setTimeout(r, IMG_WAIT_MS)),
  ])
}

function doubleRaf(win: Window): Promise<void> {
  return new Promise((resolve) => {
    win.requestAnimationFrame(() => {
      win.requestAnimationFrame(() => resolve())
    })
  })
}

function armIframeCleanup(iframe: HTMLIFrameElement, onAfterPrint?: () => void) {
  const win = iframe.contentWindow
  let settled = false
  const finish = () => {
    if (settled) return
    settled = true
    try {
      win?.removeEventListener('afterprint', onAfter)
    } catch {
      /* ignore */
    }
    window.clearTimeout(timer)
    try {
      onAfterPrint?.()
    } catch {
      /* ignore */
    }
    cleanupPrintIframe()
  }
  const onAfter = () => finish()
  try {
    win?.addEventListener('afterprint', onAfter)
  } catch {
    /* ignore */
  }
  const timer = window.setTimeout(finish, CLEANUP_MS)
}

/** Injecte un script auto-print pour l’onglet aperçu (Safari / bloqueurs iframe). */
export function withAutoPrintScript(html: string): string {
  const script = `<script>
(function(){
  async function go(){
    try {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
    } catch(e) {}
    try {
      var imgs = Array.prototype.slice.call(document.images || []);
      await Promise.all(imgs.map(function(img){
        if (img.complete) return Promise.resolve();
        if (img.decode) return img.decode().catch(function(){});
        return new Promise(function(r){ img.onload=img.onerror=function(){r()}; });
      }));
    } catch(e) {}
    requestAnimationFrame(function(){
      requestAnimationFrame(function(){
        try { window.focus(); window.print(); } catch(e) {}
      });
    });
  }
  if (document.readyState === 'complete') go();
  else window.addEventListener('load', go);
})();
</script>`
  if (/<\/body>/i.test(html)) return html.replace(/<\/body>/i, `${script}</body>`)
  return `${html}${script}`
}

/** Ouvre le même HTML dans un nouvel onglet (fallback). */
export function openPrintPreview(html: string): Window | null {
  const blob = new Blob([withAutoPrintScript(html)], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const w = window.open(url, '_blank', 'noopener,noreferrer')
  window.setTimeout(() => URL.revokeObjectURL(url), 120_000)
  return w
}

export type PrintHtmlOptions = {
  /** Nombre de pages attendues — 0 → erreur, pas d’impression. */
  expectedPages?: number
  pageSelector?: string
  /** Toast après déclenchement. */
  toastMessage?: string | null
  /** Afficher bouton aperçu si print() échoue. */
  allowPreviewFallback?: boolean
  /** Appelé après afterprint (ou timeout cleanup). */
  onAfterPrint?: () => void
  /** Skip toast. */
  silent?: boolean
}

/**
 * Impression via iframe HTML (srcdoc) uniquement — jamais window.print() sur l’app.
 * Séquence : load → fonts.ready → img.decode → 2× rAF → focus → print.
 * Cleanup : afterprint ou 60s.
 */
export async function printHtmlDocument(
  html: string,
  opts: PrintHtmlOptions = {},
): Promise<PrintJobResult> {
  const pageCount =
    opts.expectedPages ??
    countPrintPages(html, opts.pageSelector ?? '.label, .sheet, article.label, section.sheet')

  // Documents A4 (picking/manifest) n’ont pas forcément .label — si expectedPages
  // n’est pas fourni et count=0, on autorise s’il y a un body non vide.
  const hasBody = /<body[\s\S]*?<\/body>/i.test(html) && !/<body[^>]*>\s*<\/body>/i.test(html)
  if (pageCount === 0 && opts.expectedPages === 0) {
    const err = tr('shippingUi.print.nothing')
    showToast(err)
    return { printed: false, count: 0, error: err }
  }
  if (opts.expectedPages != null && opts.expectedPages <= 0) {
    const err = tr('shippingUi.print.nothing')
    showToast(err)
    return { printed: false, count: 0, error: err }
  }
  if (pageCount === 0 && opts.expectedPages != null) {
    const err = tr('shippingUi.print.empty')
    showToast(err)
    return { printed: false, count: 0, error: err }
  }
  if (!html.trim() || (!hasBody && pageCount === 0)) {
    const err = tr('shippingUi.print.empty')
    showToast(err)
    return { printed: false, count: 0, error: err }
  }

  const iframe = getOrCreatePrintIframe()
  await loadSrcdoc(iframe, html)
  debugLog('iframe loaded')

  const doc = iframe.contentDocument
  const win = iframe.contentWindow
  if (!doc || !win || typeof win.print !== 'function') {
    if (opts.allowPreviewFallback !== false) {
      const preview = openPrintPreview(html)
      if (preview) {
        if (!opts.silent && opts.toastMessage !== null) {
          showToast(opts.toastMessage || tr('shippingUi.print.previewOpened'))
        }
        return { printed: false, count: pageCount || 1, openedPreview: true }
      }
    }
    showToast(tr('shippingUi.print.blocked'))
    cleanupPrintIframe()
    return { printed: false, count: pageCount || 1, error: 'print_unavailable' }
  }

  await waitFonts(doc)
  debugLog('fonts ready')
  await waitImages(doc)
  debugLog('images ready')
  await doubleRaf(win)
  debugLog('raf ready')

  let afterFired = false
  armIframeCleanup(iframe, () => {
    afterFired = true
    opts.onAfterPrint?.()
  })

  try {
    win.focus()
    debugLog('print() called')
    win.print()
    // Sur Chromium, print() est bloquant jusqu’à fermeture du dialogue.
    if (!opts.silent && opts.toastMessage !== null) {
      const msg =
        opts.toastMessage ||
        (pageCount > 0
          ? tr('shippingUi.print.startedPages', { count: pageCount })
          : tr('shippingUi.print.started'))
      showToast(msg)
    }
    return { printed: true, count: pageCount || 1 }
  } catch {
    if (opts.allowPreviewFallback !== false) {
      const preview = openPrintPreview(html)
      if (preview) {
        showToast(tr('shippingUi.print.previewOpened'))
        return { printed: false, count: pageCount || 1, openedPreview: true }
      }
    }
    showToast(tr('shippingUi.print.blocked'))
    cleanupPrintIframe()
    return { printed: false, count: pageCount || 1, error: 'print_failed', ...(afterFired ? {} : {}) }
  }
}

function chunkArray<T>(items: T[], size: number): T[][] {
  if (size <= 0) return [items]
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

async function confirmNextBatch(current: number, total: number): Promise<boolean> {
  if (total <= 1) return true
  return new Promise((resolve) => {
    showProgress(tr('shippingUi.print.batch', { current, total }))
    const bar = document.getElementById(PROGRESS_ID)
    if (!bar) {
      resolve(true)
      return
    }
    const card = bar.querySelector('[data-role="card"]') as HTMLDivElement | null
    if (!card) {
      resolve(true)
      return
    }
    card.innerHTML = ''
    const title = document.createElement('div')
    title.textContent = tr('shippingUi.print.batch', { current, total })
    title.style.marginBottom = '0.75rem'
    const row = document.createElement('div')
    row.style.cssText = 'display:flex;gap:0.5rem;justify-content:center'
    const next = document.createElement('button')
    next.type = 'button'
    next.textContent = current === 1 ? tr('shippingUi.print.print') : tr('shippingUi.print.next')
    next.style.cssText =
      'background:#111;color:#fff;border:0;border-radius:0.5rem;padding:0.45rem 0.9rem;font:600 13px system-ui;cursor:pointer'
    const cancel = document.createElement('button')
    cancel.type = 'button'
    cancel.textContent = tr('shippingUi.print.cancel')
    cancel.style.cssText =
      'background:#f5f5f5;color:#111;border:1px solid #ddd;border-radius:0.5rem;padding:0.45rem 0.9rem;font:600 13px system-ui;cursor:pointer'
    next.onclick = () => {
      hideProgress()
      resolve(true)
    }
    cancel.onclick = () => {
      hideProgress()
      resolve(false)
    }
    row.append(next, cancel)
    card.append(title, row)
  })
}

/**
 * Imprime un payload labels en lots de PRINT_BATCH_SIZE.
 * Retourne printed=true si au moins un lot a été envoyé à l’imprimante.
 */
export async function printLabelsPayload(
  data: PrintLabelsPayload,
  opts?: {
    logoDataUrl?: string | null
    onAfterPrint?: (orderIds: string[]) => void
    silent?: boolean
  },
): Promise<PrintJobResult> {
  if (!data.labels.length) {
    showToast(tr('shippingUi.print.noLabels'))
    return { printed: false, count: 0, error: 'empty' }
  }

  const batches = chunkArray(data.labels, PRINT_BATCH_SIZE)
  let printedAny = false
  let totalPrinted = 0
  const allPrintedIds: string[] = []

  for (let i = 0; i < batches.length; i++) {
    const batch = batches[i]!
    const ok = await confirmNextBatch(i + 1, batches.length)
    if (!ok) break

    const payload: PrintLabelsPayload = { ...data, labels: batch }
    const html = buildLabelsPrintHtml(payload, { logoDataUrl: opts?.logoDataUrl })
    debugLog(`html ready (${batch.length} labels, batch ${i + 1}/${batches.length})`)

    const result = await printHtmlDocument(html, {
      expectedPages: batch.length,
      pageSelector: '.label',
      toastMessage:
        batches.length > 1
          ? tr('shippingUi.print.labelsBatch', { count: batch.length, current: i + 1, total: batches.length })
          : tr('shippingUi.print.labels', { count: batch.length }),
      silent: opts?.silent,
      onAfterPrint: () => {
        const ids = batch.map((l) => l.orderId)
        allPrintedIds.push(...ids)
        opts?.onAfterPrint?.(ids)
      },
    })
    if (result.printed || result.openedPreview) {
      printedAny = result.printed || printedAny
      totalPrinted += batch.length
      // Si aperçu : on considère le job « envoyé » côté UX ; mark-printed
      // reste déclenché via onAfterPrint du cleanup (timeout) ou explicitement.
      if (result.openedPreview && !result.printed) {
        const ids = batch.map((l) => l.orderId)
        allPrintedIds.push(...ids)
        opts?.onAfterPrint?.(ids)
      }
    } else if (result.error) {
      hideProgress()
      return { printed: printedAny, count: totalPrinted, error: result.error }
    }
  }

  hideProgress()
  return { printed: printedAny || allPrintedIds.length > 0, count: totalPrinted || data.labels.length }
}

export async function printPickingPayload(data: PrintPickingPayload): Promise<PrintJobResult> {
  const html = buildPickingPrintHtml(data)
  debugLog(`html ready (picking, ${data.orders.length} orders)`)
  return printHtmlDocument(html, {
    expectedPages: 1,
    pageSelector: '.doc',
    toastMessage: tr('shippingUi.print.picking'),
  })
}

export async function printManifestPayload(data: PrintManifestPayload): Promise<PrintJobResult> {
  const html = buildManifestPrintHtml(data)
  debugLog(`html ready (manifest ${data.code}, ${data.rows.length} rows)`)
  return printHtmlDocument(html, {
    expectedPages: 1,
    pageSelector: 'body',
    toastMessage: tr('shippingUi.print.manifest', { code: data.code }),
  })
}

export type MixedPrintStep = {
  kind: PrintDocumentKind
  title: string
  html: string
  expectedPages?: number
  pageSelector?: string
}

/**
 * Formats mixtes (100×150 + A4) : jobs séparés, un après l’autre avec « Suivant ».
 */
export async function printMixedJobs(steps: MixedPrintStep[]): Promise<PrintJobResult> {
  if (!steps.length) {
    showToast(tr('shippingUi.print.nothing'))
    return { printed: false, count: 0, error: 'empty' }
  }
  let printedAny = false
  let count = 0
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i]!
    const ok = await confirmNextBatch(i + 1, steps.length)
    if (!ok) break
    showProgress(step.title || tr('shippingUi.print.batch', { current: i + 1, total: steps.length }))
    const result = await printHtmlDocument(step.html, {
      expectedPages: step.expectedPages,
      pageSelector: step.pageSelector,
      toastMessage: step.title,
      silent: false,
    })
    if (result.printed || result.openedPreview) {
      printedAny = true
      count += result.count
    }
  }
  hideProgress()
  return { printed: printedAny, count }
}

export { buildManifestPrintHtml, buildLabelsPrintHtml, buildPickingPrintHtml, showToast as showPrintToast }
