import { lazy, type ComponentType, type LazyExoticComponent } from 'react'

import { storageGet, storageRemove, storageSet } from '@/lib/storage'

function isChunkLoadError(err: unknown): boolean {
  if (!(err instanceof Error)) return false
  return /Failed to fetch dynamically imported module|Importing a module script failed|Unexpected end of script|error loading dynamically imported module/i.test(
    err.message,
  )
}

/** Une fois par session : rechargement complet si un chunk Vite est manquant (déploiement / cache Safari). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
): LazyExoticComponent<T> {
  return lazy(() =>
    factory().catch((err: unknown) => {
      if (isChunkLoadError(err) && !storageGet('chunkReload')) {
        storageSet('chunkReload', '1')
        window.location.reload()
        return new Promise<{ default: T }>(() => {})
      }
      storageRemove('chunkReload')
      throw err
    }),
  )
}

export function clearChunkReloadFlag() {
  try {
    storageRemove('chunkReload')
  } catch {
    // private mode
  }
}