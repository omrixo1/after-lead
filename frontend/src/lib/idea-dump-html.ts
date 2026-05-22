/** Détecte si une chaîne ressemble à du HTML TipTap / éditeur riche. */
export function isHtmlContent(value: string): boolean {
  const t = value.trim()
  if (!t) return false
  return /^<[a-z][\s\S]*>/i.test(t) || /<(p|div|ul|ol|h[1-6]|blockquote|img|table)\b/i.test(t)
}

/** Texte brut sans balises (aperçu cartes, titres). */
export function stripHtml(html: string): string {
  if (!html.trim()) return ''
  if (typeof document === 'undefined') {
    return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  }
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim()
}

export function splitNoteBody(full: string): { title: string; content: string } {
  const trimmed = full.trim()
  if (!trimmed) return { title: '', content: '' }
  const newline = full.indexOf('\n')
  if (newline === -1) {
    if (isHtmlContent(full)) {
      const plain = stripHtml(full)
      return { title: plain, content: full.trim() }
    }
    return { title: full.trimStart(), content: '' }
  }
  return {
    title: full.slice(0, newline).trimEnd(),
    content: full.slice(newline + 1).replace(/^\n+/, ''),
  }
}

/** Longueur max du titre auto-généré (en-tête compose + sauvegarde). */
export const IDEA_DUMP_AUTO_TITLE_MAX = 72

function truncateAutoTitle(text: string, maxLen: number): string {
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (normalized.length <= maxLen) return normalized
  const cut = normalized.slice(0, maxLen)
  const lastSpace = cut.lastIndexOf(' ')
  const base =
    lastSpace > Math.floor(maxLen * 0.55) ? cut.slice(0, lastSpace) : cut.trimEnd()
  return `${base}…`
}

/** Première ligne utile du contenu, tronquée pour l’en-tête. */
export function deriveAutoTitleFromContent(
  content: string,
  maxLen = IDEA_DUMP_AUTO_TITLE_MAX,
): string {
  const trimmed = content.trim()
  if (!trimmed) return ''

  let line: string
  if (isHtmlContent(trimmed)) {
    const plain = stripHtml(trimmed)
    line =
      plain
        .split('\n')
        .map((l) => l.trim())
        .find((l) => l.length > 0) ?? plain
  } else {
    const newline = trimmed.indexOf('\n')
    line = newline === -1 ? trimmed : trimmed.slice(0, newline).trim()
  }

  line = line.replace(/\s+/g, ' ').trim()
  if (!line) return ''
  return truncateAutoTitle(line, maxLen)
}

export function joinNoteBody(title: string, content: string): string {
  const t = title.trim()
  const c = content.trim()
  if (!t && !c) return ''
  if (!c) return t
  if (!t) return c
  return `${t}\n\n${c}`
}

/** Contenu vide TipTap. */
export function isEmptyEditorHtml(html: string): boolean {
  const t = html.trim()
  if (!t) return true
  if (t === '<p></p>' || t === '<p><br></p>') return true
  if (/<img\b/i.test(t)) return false
  return stripHtml(html).length === 0
}
