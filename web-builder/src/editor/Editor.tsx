import { useEffect, useState } from 'react'

import { TooltipProvider } from '@/components/ui/tooltip'
import { StoreNavProvider } from '@/context/StoreNavContext'
import { fetchPageContent, fetchWebsitePages, type DashboardStorePage } from '@/lib/dashboard-api'
import { parseBuilderRoute } from '@/lib/builder-route'
import { useEditorStore } from '@/store'

import { Canvas } from './Canvas'
import { Outline } from './Outline'
import { useSectionAddFlow } from './section-add-flow'
import { SectionVariantGallery } from './SectionVariantGallery'
import { SettingsPanel } from './SettingsPanel'
import { TopBar } from './TopBar'

type EditorProps = {
  mode?: 'standalone' | 'page'
}

export function Editor({ mode = 'standalone' }: EditorProps) {
  const {
    galleryOpen,
    gallerySectionType,
    handlePickSectionType,
    handlePickVariant,
    handleBrowseVariants,
    handleGalleryPickVariant,
    closeGallery,
  } = useSectionAddFlow()
  const pageContext = useEditorStore((s) => s.pageContext)
  const [loadState, setLoadState] = useState<'idle' | 'loading' | 'ready' | 'error'>(
    mode === 'page' ? 'loading' : 'ready',
  )
  const [loadError, setLoadError] = useState<string | null>(null)
  const [websitePages, setWebsitePages] = useState<DashboardStorePage[]>([])

  useEffect(() => {
    if (!pageContext?.websiteId) {
      setWebsitePages([])
      return
    }
    let cancelled = false
    void fetchWebsitePages(pageContext.websiteId)
      .then((pages) => {
        if (!cancelled) setWebsitePages(pages)
      })
      .catch(() => {
        if (!cancelled) setWebsitePages([])
      })
    return () => {
      cancelled = true
    }
  }, [pageContext?.websiteId])

  useEffect(() => {
    if (mode !== 'page') return

    const route = parseBuilderRoute()
    if (!route) {
      setLoadState('error')
      setLoadError('URL builder invalide — attendu #/builder/:websiteId/:pageId')
      return
    }

    const { setPageContext, loadEditorState } = useEditorStore.getState()
    setPageContext(route)
    setLoadState('loading')

    fetchPageContent(route.pageId, { preferDashboardHandshake: true })
      .then((content) => {
        loadEditorState(content)
        setLoadState('ready')
      })
      .catch((err: unknown) => {
        setLoadState('error')
        setLoadError(err instanceof Error ? err.message : 'Chargement impossible')
      })
  }, [mode])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey
      if (!meta) return
      if (e.key === 'z' && e.shiftKey) {
        e.preventDefault()
        useEditorStore.temporal.getState().redo()
      } else if (e.key === 'z') {
        e.preventDefault()
        useEditorStore.temporal.getState().undo()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  if (loadState === 'loading') {
    return (
      <div className="flex h-dvh items-center justify-center bg-background text-sm text-muted-foreground">
        Chargement de la page…
      </div>
    )
  }

  if (loadState === 'error') {
    const sessionExpired =
      loadError != null && /session|expirée|révoquée|reconnectez/i.test(loadError)
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-background p-6 text-center">
        <p className="text-sm font-medium text-destructive">Impossible d&apos;ouvrir le builder</p>
        <p className="max-w-md text-sm text-muted-foreground">{loadError}</p>
        {sessionExpired ? (
          <p className="max-w-md text-xs text-muted-foreground">
            Gardez l&apos;onglet du dashboard ouvert, reconnectez-vous si besoin, puis rouvrez le
            builder depuis la liste des sites.
          </p>
        ) : null}
      </div>
    )
  }

  return (
    <StoreNavProvider
      websiteId={pageContext?.websiteId ?? null}
      currentPageId={pageContext?.pageId ?? null}
      pages={websitePages}
      navigationKind="off"
    >
      <TooltipProvider>
        <div className="flex h-dvh flex-col overflow-hidden bg-background">
          <TopBar />
          <div className="flex min-h-0 flex-1">
            <Outline
              onPickSectionType={handlePickSectionType}
              onPickSectionVariant={handlePickVariant}
              onBrowseSectionVariants={handleBrowseVariants}
            />
            <main className="flex min-w-0 flex-1 flex-col">
              <Canvas
                onPickSectionType={handlePickSectionType}
                onPickSectionVariant={handlePickVariant}
                onBrowseSectionVariants={handleBrowseVariants}
              />
            </main>
            <SettingsPanel />
          </div>
          <SectionVariantGallery
            open={galleryOpen}
            sectionType={gallerySectionType}
            onOpenChange={closeGallery}
            onPick={handleGalleryPickVariant}
          />
        </div>
      </TooltipProvider>
    </StoreNavProvider>
  )
}
