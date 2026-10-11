/** Bascule mock ↔ API réelle (défaut : API réelle). */
export function useMockSources(): boolean {
  const flag = (import.meta.env.VITE_USE_MOCK as string | undefined)?.trim().toLowerCase()
  return flag === '1' || flag === 'true' || flag === 'yes'
}

export type CursorPage<T> = {
  data: T[]
  nextCursor: string | null
  hasMore: boolean
  total: number
}
