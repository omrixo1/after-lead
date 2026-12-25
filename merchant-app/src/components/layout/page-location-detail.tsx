import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

const PageLocationDetailContext = createContext<{
  detail: string | null
  setDetail: (value: string | null) => void
} | null>(null)

export function PageLocationDetailProvider({ children }: { children: ReactNode }) {
  const [detail, setDetail] = useState<string | null>(null)
  return (
    <PageLocationDetailContext.Provider value={{ detail, setDetail }}>
      {children}
    </PageLocationDetailContext.Provider>
  )
}

export function usePageLocationDetailValue(): string | null {
  return useContext(PageLocationDetailContext)?.detail ?? null
}

/** Pages with a live record name (order, product, supplier…) publish it as the top-bar item. */
export function usePageLocationDetail(detail: string | null | undefined) {
  const ctx = useContext(PageLocationDetailContext)
  useEffect(() => {
    if (!ctx) return
    ctx.setDetail(detail?.trim() ? detail : null)
    return () => ctx.setDetail(null)
  }, [ctx, detail])
}
