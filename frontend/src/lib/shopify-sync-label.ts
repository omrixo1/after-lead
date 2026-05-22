/** Libellé français pour `ChannelIntegration.lastSyncAt` (boutique Shopify). */
export function formatShopifyLastSyncLabelFr(lastSyncAt: string | null | undefined): string {
  if (!lastSyncAt) return 'Jamais synchronisé'
  const t = new Date(lastSyncAt).getTime()
  if (Number.isNaN(t)) return 'Jamais synchronisé'
  const sec = Math.max(0, Math.floor((Date.now() - t) / 1000))
  if (sec < 60) {
    return `Dernière sync: il y a ${sec} seconde${sec === 1 ? '' : 's'}`
  }
  const min = Math.floor(sec / 60)
  if (min < 60) {
    return `Dernière sync: il y a ${min} minute${min === 1 ? '' : 's'}`
  }
  const h = Math.floor(min / 60)
  if (h < 24) {
    return `Dernière sync: il y a ${h} heure${h === 1 ? '' : 's'}`
  }
  const d = Math.floor(h / 24)
  return `Dernière sync: il y a ${d} jour${d === 1 ? '' : 's'}`
}
