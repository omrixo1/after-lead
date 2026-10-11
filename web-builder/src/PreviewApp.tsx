import { useEffect, useMemo, useState } from 'react'

import { BuilderMediaProvider } from '@/context/BuilderMediaContext'
import { StoreNavProvider } from '@/context/StoreNavContext'
import { fetchWebsitePages, type DashboardStorePage } from '@/lib/dashboard-api'
import { readPreviewPayload } from '@/lib/preview'
import { StorefrontRenderer } from '@/renderer/StorefrontRenderer'

export function PreviewApp() {
  const payload = useMemo(() => readPreviewPayload(), [])
  const [pages, setPages] = useState<DashboardStorePage[]>([])

  useEffect(() => {
    const websiteId = payload?.pageContext?.websiteId
    if (!websiteId) {
      setPages([])
      return
    }
    let cancelled = false
    void fetchWebsitePages(websiteId).then((rows) => {
      if (!cancelled) setPages(rows)
    })
    return () => {
      cancelled = true
    }
  }, [payload?.pageContext?.websiteId])

  if (!payload) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background p-6 text-center">
        <p className="text-sm text-muted-foreground">
          Aucune donnée d’aperçu. Ouvrez l’aperçu depuis l’éditeur Builder.
        </p>
      </div>
    )
  }

  const template = payload.templates.find((t) => t.id === payload.activeTemplateId)

  if (!template) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background p-6 text-center">
        <p className="text-sm text-muted-foreground">Page introuvable dans l’aperçu.</p>
      </div>
    )
  }

  return (
    <BuilderMediaProvider accessToken={payload.accessToken ?? null}>
      <StoreNavProvider
        websiteId={payload.pageContext?.websiteId ?? null}
        currentPageId={payload.pageContext?.pageId ?? null}
        pages={pages}
        navigationKind={payload.pageContext ? 'hash' : 'off'}
      >
        <div className="min-h-dvh w-full bg-[var(--store-background)]">
          <StorefrontRenderer
            template={template}
            theme={payload.theme}
            className="min-h-dvh w-full"
          />
        </div>
      </StoreNavProvider>
    </BuilderMediaProvider>
  )
}
