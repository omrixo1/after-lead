/** Broadcast when the access token in storage changes (login, refresh, logout). */

export type AccessTokenListener = (token: string | null) => void

const listeners = new Set<AccessTokenListener>()

export function onAccessTokenChange(listener: AccessTokenListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function notifyAccessTokenChange(token: string | null) {
  for (const listener of listeners) {
    try {
      listener(token)
    } catch {
      /* ignore listener errors */
    }
  }
}
