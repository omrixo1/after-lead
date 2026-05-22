/** Transforme un libellé en identifiant technique (minuscules, tirets, sans accents). */
export function slugifyRoleLabel(label: string): string {
  const nfd = label.normalize('NFD')
  const withoutCombining = nfd.replace(/[\u0300-\u036f]/g, '')
  const base = withoutCombining
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-+/g, '-')
  const capped = base.slice(0, 80)
  return capped.length >= 2 ? capped : 'poste'
}
