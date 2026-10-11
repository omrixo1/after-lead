import ideaDumpExportCss from '@/styles/idea-dump-export.css?inline'

/** CSS partagé impression / PDF / Word (miroir de l’éditeur). */
export const IDEA_DUMP_EXPORT_STYLES = ideaDumpExportCss

export async function waitForIdeaDumpExportFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts?.ready) return
  try {
    await document.fonts.ready
  } catch {
    // ignore
  }
}

/** Injecte polices + styles prose dans un document d’export (iframe, etc.). */
export function injectIdeaDumpExportStyles(targetDoc: Document): void {
  if (targetDoc.getElementById('idea-dump-export-styles')) return

  const style = targetDoc.createElement('style')
  style.id = 'idea-dump-export-styles'
  style.textContent = IDEA_DUMP_EXPORT_STYLES
  targetDoc.head.appendChild(style)

  if (typeof document === 'undefined') return

  for (const link of document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')) {
    const href = link.href
    if (!href) continue
    const duplicate = targetDoc.querySelector<HTMLLinkElement>(`link[rel="stylesheet"][href="${href}"]`)
    if (duplicate) continue
    const clone = targetDoc.createElement('link')
    clone.rel = 'stylesheet'
    clone.href = href
    targetDoc.head.appendChild(clone)
  }
}

/** Monte la feuille d’export dans le document courant (capture PDF). */
export function ensureIdeaDumpExportStylesInDocument(): void {
  if (typeof document === 'undefined') return
  injectIdeaDumpExportStyles(document)
}
