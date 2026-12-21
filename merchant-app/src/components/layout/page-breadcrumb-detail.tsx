import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

const PageBreadcrumbDetailContext = createContext<{
  detail: string | null
  setDetail: (value: string | null) => void
} | null>(null)

export function PageBreadcrumbDetailProvider({ children }: { children: ReactNode }) {
  const [detail, setDetail] = useState<string | null>(null)
  return (
    <PageBreadcrumbDetailContext.Provider value={{ detail, setDetail }}>
      {children}
    </PageBreadcrumbDetailContext.Provider>
  )
}

export function usePageBreadcrumbDetailValue(): string | null {
  return useContext(PageBreadcrumbDetailContext)?.detail ?? null
}

/** Pages with a live record name (channel, supplier…) publish it as the last crumb. */
export function usePageBreadcrumbDetail(detail: string | null | undefined) {
  const ctx = useContext(PageBreadcrumbDetailContext)
  useEffect(() => {
    if (!ctx) return
    ctx.setDetail(detail?.trim() ? detail : null)
    return () => ctx.setDetail(null)
  }, [ctx, detail])
}
