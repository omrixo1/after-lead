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

const IFRAME_ID = 'erp-print-iframe'
const TOAST_ID = 'erp-print-blocked-toast'
const FONT_WAIT_MS = 1_500
const CLEANUP_MS = 60_000

function log(...args: unknown[]) {
  if (import.meta.env.DEV) console.debug('print:', ...args)
}

function showPrintBlockedToast(
  message = 'Impression bloquée — Télécharger le PDF',
) {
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
  window.setTimeout(() => el.remove(), 7000)
}

/** Iframe hors écran — jamais display:none (Safari charge mal sinon). */
export function getOrCreatePrintIframe(): HTMLIFrameElement {
  let iframe = document.getElementById(IFRAME_ID) as HTMLIFrameElement | null
  if (!iframe) {
    iframe = document.createElement('iframe')
    iframe.id = IFRAME_ID
    iframe.setAttribute('aria-hidden', 'true')
    iframe.setAttribute('title', 'Impression')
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
  log('cleanup')
}

function loadSrcdoc(iframe: HTMLIFrameElement, html: string): Promise<void> {
  return new Promise((resolve) => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      iframe.removeEventListener('load', finish)
      resolve()
    }
    iframe.addEventListener('load', finish)
    iframe.srcdoc = html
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

async function waitFonts(iframe: HTMLIFrameElement): Promise<'ok' | 'timeout'> {
  const doc = iframe.contentDocument
  const fontsReady = doc?.fonts?.ready
  if (!fontsReady) return 'ok'
  const result = await Promise.race([
    fontsReady.then(() => 'ok' as const).catch(() => 'ok' as const),
    new Promise<'timeout'>((r) => window.setTimeout(() => r('timeout'), FONT_WAIT_MS)),
  ])
  return result
}

function armIframeCleanup(iframe: HTMLIFrameElement) {
  const win = iframe.contentWindow
  let settled = false
  const finish = () => {
    if (settled) return
    settled = true
    try {
      win?.removeEventListener('afterprint', finish)
    } catch {
      /* ignore */
    }
    window.clearTimeout(timer)
    cleanupPrintIframe()
  }
  try {
    win?.addEventListener('afterprint', finish)
  } catch {
    /* ignore */
  }
  const timer = window.setTimeout(finish, CLEANUP_MS)
}

/**
 * Impression via iframe HTML (srcdoc).
 * Résout dès que print() retourne (bloquant jusqu’à fermeture du dialogue sur Chromium).
 * Cleanup en arrière-plan (afterprint / 60s) — Safari/Arc.
 */
export async function printHtmlDocument(html: string): Promise<void> {
  const iframe = getOrCreatePrintIframe()
  await loadSrcdoc(iframe, html)
  log('iframe loaded')

  const fonts = await waitFonts(iframe)
  log(fonts === 'ok' ? 'fonts ok' : 'fonts ok/timeout')

  const win = iframe.contentWindow
  if (!win || typeof win.print !== 'function') {
    showPrintBlockedToast()
    cleanupPrintIframe()
    return
  }

  armIframeCleanup(iframe)

  try {
    win.focus()
    log('print() called')
    win.print()
  } catch {
    showPrintBlockedToast()
    cleanupPrintIframe()
  }
}

export async function printLabelsPayload(
  data: PrintLabelsPayload,
  opts?: { logoDataUrl?: string | null },
): Promise<void> {
  const html = buildLabelsPrintHtml(data, opts)
  log(`html ready (${data.labels.length} labels)`)
  await printHtmlDocument(html)
}

export async function printPickingPayload(data: PrintPickingPayload): Promise<void> {
  const html = buildPickingPrintHtml(data)
  log(`html ready (picking, ${data.orders.length} orders)`)
  await printHtmlDocument(html)
}

export async function printManifestPayload(data: PrintManifestPayload): Promise<void> {
  const html = buildManifestPrintHtml(data)
  log(`html ready (manifest ${data.code}, ${data.rows.length} rows)`)
  await printHtmlDocument(html)
}

export { buildManifestPrintHtml }
