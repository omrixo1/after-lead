export function formatDriveDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  }).format(d)
}

/** Nom affiché sur les cartes Drive — troncature milieu + extension conservée. */
/** Aligné sur le backend (`DRIVE_TRASH_RETENTION_DAYS`). */
export const DRIVE_TRASH_RETENTION_DAYS = 15

export function truncateDriveFileName(name: string, maxLength = 42): string {
  const trimmed = name.trim()
  if (trimmed.length <= maxLength) return trimmed

  const dot = trimmed.lastIndexOf('.')
  const hasExt = dot > 0 && dot < trimmed.length - 1
  const ext = hasExt ? trimmed.slice(dot) : ''
  const stem = hasExt ? trimmed.slice(0, dot) : trimmed
  const budget = maxLength - ext.length - 3

  if (budget < 2) {
    return `${trimmed.slice(0, maxLength - 3)}...`
  }

  const headLen = Math.max(4, Math.ceil(budget * 0.55))
  const tailLen = Math.max(2, budget - headLen)

  if (stem.length <= headLen + tailLen) {
    return `${stem}${ext}`
  }

  return `${stem.slice(0, headLen)}...${stem.slice(-tailLen)}${ext}`
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10_240 ? 1 : 0)} Ko`
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(bytes < 10_485_760 ? 1 : 0)} Mo`
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} Go`
}
