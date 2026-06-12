import { useEffect, useState } from 'react'
import {
  Check,
  ExternalLink,
  Loader2,
  Monitor,
  Redo2,
  Save,
  Smartphone,
  Undo2,
  Upload,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  fetchWebsitePages,
  publishPage,
  savePageContent,
  switchBuilderPage,
  type DashboardStorePage,
} from '@/lib/dashboard-api'
import { editorStateToStoredContent } from '@/lib/page-content'
import { openPreviewWindow } from '@/lib/preview'
import { useEditorStore } from '@/store'

const AFTER_LEAD_LOGO = '/logo/logo%20after%20lead.svg'

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

export function TopBar() {
  const templates = useEditorStore((s) => s.templates)
  const activeTemplateId = useEditorStore((s) => s.activeTemplateId)
  const pageContext = useEditorStore((s) => s.pageContext)
  const device = useEditorStore((s) => s.device)
  const switchTemplate = useEditorStore((s) => s.switchTemplate)
  const setDevice = useEditorStore((s) => s.setDevice)
  const setPageContext = useEditorStore((s) => s.setPageContext)
  const loadEditorState = useEditorStore((s) => s.loadEditorState)

  const [websitePages, setWebsitePages] = useState<DashboardStorePage[]>([])
  const [pagesLoading, setPagesLoading] = useState(false)
  const [pageSwitching, setPageSwitching] = useState(false)
  const [pageSwitchError, setPageSwitchError] = useState<string | null>(null)

  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [publishStatus, setPublishStatus] = useState<SaveStatus>('idle')
  const [publishError, setPublishError] = useState<string | null>(null)

  const undo = () => useEditorStore.temporal.getState().undo()
  const redo = () => useEditorStore.temporal.getState().redo()

  useEffect(() => {
    if (!pageContext) {
      setWebsitePages([])
      return
    }
    let cancelled = false
    setPagesLoading(true)
    void fetchWebsitePages(pageContext.websiteId)
      .then((pages) => {
        if (!cancelled) setWebsitePages(pages)
      })
      .catch(() => {
        if (!cancelled) setWebsitePages([])
      })
      .finally(() => {
        if (!cancelled) setPagesLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [pageContext?.websiteId])

  const handleWebsitePageChange = async (pageId: string) => {
    if (!pageContext || pageId === pageContext.pageId || pageSwitching) return
    setPageSwitching(true)
    setPageSwitchError(null)
    try {
      const content = await switchBuilderPage(pageId)
      loadEditorState(content)
      setPageContext({ websiteId: pageContext.websiteId, pageId })
      useEditorStore.getState().select(null)
    } catch (err) {
      setPageSwitchError(err instanceof Error ? err.message : 'Changement de page impossible.')
    } finally {
      setPageSwitching(false)
    }
  }

  const saveEditor = async () => {
    const state = useEditorStore.getState()
    if (pageContext) {
      setSaveStatus('saving')
      setSaveError(null)
      const stored = editorStateToStoredContent(state)
      const result = await savePageContent(pageContext.pageId, stored, state.theme)
      if (result.ok) {
        setSaveStatus('saved')
        window.setTimeout(() => setSaveStatus('idle'), 2500)
      } else {
        setSaveStatus('error')
        setSaveError(result.message)
      }
      return
    }
    const payload = {
      templates: state.templates,
      activeTemplateId: state.activeTemplateId,
      theme: state.theme,
    }
    const json = JSON.stringify(payload, null, 2)
    void navigator.clipboard.writeText(json)
  }

  const handlePublish = async () => {
    if (!pageContext) return
    setPublishStatus('saving')
    setPublishError(null)
    const state = useEditorStore.getState()
    const stored = editorStateToStoredContent(state)
    const saveResult = await savePageContent(pageContext.pageId, stored, state.theme)
    if (!saveResult.ok) {
      setPublishStatus('error')
      setPublishError(saveResult.message)
      return
    }
    const publishResult = await publishPage(pageContext.pageId)
    if (publishResult.ok) {
      setPublishStatus('saved')
      window.setTimeout(() => setPublishStatus('idle'), 2500)
    } else {
      setPublishStatus('error')
      setPublishError(publishResult.message)
    }
  }

  const saveLabel = (() => {
    if (!pageContext) return 'Copier JSON'
    if (saveStatus === 'saving') return 'Enregistrement…'
    if (saveStatus === 'saved') return 'Enregistré'
    if (saveStatus === 'error') return 'Erreur'
    return 'Sauvegarder'
  })()

  const publishLabel = (() => {
    if (publishStatus === 'saving') return 'Publication…'
    if (publishStatus === 'saved') return 'Publié'
    if (publishStatus === 'error') return 'Erreur'
    return 'Publier'
  })()

  const activeWebsitePageName =
    websitePages.find((p) => p.id === pageContext?.pageId)?.name ??
    templates.find((t) => t.id === activeTemplateId)?.name ??
    'Page'

  return (
    <header className="flex h-[var(--editor-topbar-height)] shrink-0 items-center justify-between gap-2 border-b bg-card px-2.5">
      <div className="flex min-w-0 items-center gap-2">
        <img
          src={AFTER_LEAD_LOGO}
          alt="After Lead"
          className="block h-6 w-auto max-w-[5rem] shrink-0 object-contain object-left"
        />
        {pageContext ? (
        <Select
          value={pageContext.pageId}
          onValueChange={(pageId) => void handleWebsitePageChange(pageId)}
          disabled={pagesLoading || pageSwitching || websitePages.length === 0}
        >
          <SelectTrigger
            size="compact"
            className="w-auto max-w-[6.5rem]"
            title={pageSwitchError ?? activeWebsitePageName}
          >
            {pageSwitching || pagesLoading ? (
              <Loader2 className="size-3 shrink-0 animate-spin text-muted-foreground" />
            ) : null}
            <SelectValue
              className="truncate"
              placeholder={activeWebsitePageName}
            />
          </SelectTrigger>
          <SelectContent align="start" className="min-w-[10rem]">
            {websitePages.map((page) => (
              <SelectItem key={page.id} value={page.id}>
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate">{page.name}</span>
                  {page.status === 'draft' ? (
                    <span className="shrink-0 text-xs text-muted-foreground">Brouillon</span>
                  ) : null}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        ) : (
        <Select value={activeTemplateId} onValueChange={switchTemplate}>
          <SelectTrigger size="compact" className="w-auto max-w-[6.5rem]">
            <SelectValue className="truncate" />
          </SelectTrigger>
          <SelectContent>
            {templates.map((t) => (
              <SelectItem key={t.id} value={t.id}>
                {t.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        )}
      </div>

      <Tabs value={device} onValueChange={(v) => setDevice(v as 'desktop' | 'mobile')}>
        <TabsList className="h-7 p-0.5">
          <TabsTrigger value="desktop" className="size-6 px-1.5 text-xs [&_svg]:size-3.5">
            <Monitor className="size-3.5" />
          </TabsTrigger>
          <TabsTrigger value="mobile" className="size-6 px-1.5 text-xs [&_svg]:size-3.5">
            <Smartphone className="size-3.5" />
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="flex shrink-0 items-center gap-0.5">
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          onClick={undo}
          title="Annuler (⌘Z)"
        >
          <Undo2 className="size-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          onClick={redo}
          title="Rétablir (⌘⇧Z)"
        >
          <Redo2 className="size-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          onClick={openPreviewWindow}
          title="Aperçu en plein écran"
        >
          <ExternalLink className="size-3.5" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          className="size-7"
          disabled={saveStatus === 'saving'}
          onClick={() => void saveEditor()}
          title={saveError ?? saveLabel}
        >
          {saveStatus === 'saving' ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : saveStatus === 'saved' ? (
            <Check className="size-3.5 text-emerald-600" />
          ) : (
            <Save className="size-3.5" />
          )}
        </Button>
        <Button
          size="icon"
          className="size-7"
          disabled={!pageContext || publishStatus === 'saving'}
          onClick={() => void handlePublish()}
          title={publishError ?? publishLabel}
        >
          {publishStatus === 'saving' ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : publishStatus === 'saved' ? (
            <Check className="size-3.5" />
          ) : (
            <Upload className="size-3.5" />
          )}
        </Button>
      </div>
    </header>
  )
}
