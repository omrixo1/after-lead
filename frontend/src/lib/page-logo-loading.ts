/** Indique si la phase « logo » doit s’afficher avant tout squelette. */
export type PageLogoLoadingFlags = {
  fulfillmentNavReady?: boolean
  fulfillmentSettingsLoading?: boolean
  loadingStores?: boolean
}

export function isPageLogoLoadingPhase(flags: PageLogoLoadingFlags): boolean {
  if (flags.fulfillmentSettingsLoading) return true
  if (flags.fulfillmentNavReady === false) return true
  if (flags.loadingStores) return true
  return false
}
