import { useCallback, useEffect, useState } from 'react'

import { apiFetch } from '@/lib/api'
import { StoreNavProvider } from '@/context/StoreNavContext'
import {
  fetchPageContent,
  fetchWebsitePages,
  type DashboardStorePage,
  type PageEditorPayload,
} from '@/lib/dashboard-api'
import { pageSlugPath } from '@/lib/nav-link'
import {
  parseStorePreviewRoute,
  type StorePreviewRoute,
} from '@/lib/store-preview-route'
import { invalidateCatalogCache } from '@/products/productSource'
import { StorefrontRenderer } from '@/renderer/StorefrontRenderer'
import type { Template, Theme } from '@/types'

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | {
      status: 'ready'
      template: Template
      theme: Theme
      storefrontSubdomain: string | null
      websiteId: string
      pages: DashboardStorePage[]
      currentPageId: string
      anchor: string | null
    }

function resolvePageContent(payload: PageEditorPayload): { template: Template; theme: Theme } | null {
  const template = payload.templates.find((t) => t.id === payload.activeTemplateId)
  if (!template) return null
  return { template, theme: payload.theme }
}

function findPageBySlug(pages: DashboardStorePage[], slug: string): DashboardStorePage | undefined {
  const normalized = pageSlugPath(slug)
  return (
    pages.find((p) => pageSlugPath(p.slug) === normalized) ??
    (normalized === '/' ? pages.find((p) => p.systemKey === 'home') : undefined)
  )
}

function scrollToAnchor(anchor: string | null) {
  if (!anchor?.trim()) return
  requestAnimationFrame(() => {
    document.getElementById(anchor.trim())?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    })
  })
}

export function StorePreviewApp() {
  const [route, setRoute] = useState<StorePreviewRoute | null>(() => parseStorePreviewRoute())
  const [loadState, setLoadState] = useState<LoadState>({ status: 'loading' })

  const syncRoute = useCallback(() => {
    setRoute(parseStorePreviewRoute())
  }, [])

  useEffect(() => {
    window.addEventListener('hashchange', syncRoute)
    return () => window.removeEventListener('hashchange', syncRoute)
  }, [syncRoute])

  useEffect(() => {
    if (!route) {
      setLoadState({ status: 'error', message: 'URL invalide — attendu #/store/:websiteId' })
      return
    }

    let cancelled = false
    setLoadState({ status: 'loading' })
    invalidateCatalogCache()

    ;(async () => {
      try {
        const pages = await fetchWebsitePages(route.websiteId)
        const target =
          findPageBySlug(pages, route.pageSlug) ??
          pages.find((p) => p.systemKey === 'home') ??
          pages[0]

        if (!target) {
          if (!cancelled) {
            setLoadState({ status: 'error', message: 'Aucune page pour ce site.' })
          }
          return
        }

        const [content, website] = await Promise.all([
          fetchPageContent(target.id, { preferDashboardHandshake: false }),
          apiFetch<{ subdomain?: string }>(`/websites/${route.websiteId}`).catch(() => null),
        ])
        const resolved = resolvePageContent(content)
        if (!resolved) {
          if (!cancelled) setLoadState({ status: 'error', message: 'Contenu de page introuvable.' })
          return
        }

        if (!cancelled) {
          setLoadState({
            status: 'ready',
            template: resolved.template,
            theme: resolved.theme,
            storefrontSubdomain: website?.subdomain?.trim() || null,
            websiteId: route.websiteId,
            pages,
            currentPageId: target.id,
            anchor: route.anchor,
          })
        }
      } catch (err) {
        if (!cancelled) {
          setLoadState({
            status: 'error',
            message:
              err instanceof Error
                ? err.message
                : 'Impossible de charger la vitrine. Vérifiez que le dashboard tourne (port 3003).',
          })
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [route?.websiteId, route?.pageSlug, route?.anchor])

  useEffect(() => {
    if (loadState.status === 'ready') {
      scrollToAnchor(loadState.anchor)
    }
  }, [loadState])

  if (loadState.status === 'loading') {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background text-sm text-muted-foreground">
        Chargement de la vitrine…
      </div>
    )
  }

  if (loadState.status === 'error') {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-2 bg-background p-6 text-center">
        <p className="text-sm font-medium text-destructive">Aperçu indisponible</p>
        <p className="max-w-md text-sm text-muted-foreground">{loadState.message}</p>
      </div>
    )
  }

  return (
    <StoreNavProvider
      websiteId={loadState.websiteId}
      currentPageId={loadState.currentPageId}
      pages={loadState.pages}
      navigationKind="hash"
    >
      <div className="min-h-dvh w-full bg-[var(--store-background)]">
        <StorefrontRenderer
          template={loadState.template}
          theme={loadState.theme}
          storefrontSubdomain={loadState.storefrontSubdomain}
          className="min-h-dvh w-full"
        />
      </div>
    </StoreNavProvider>
  )
}
