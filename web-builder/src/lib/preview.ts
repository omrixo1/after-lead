import { getBuilderAccessToken } from '@/lib/api'
import { useEditorStore } from '@/store'
import type { Template, Theme } from '@/types'

export const PREVIEW_STORAGE_KEY = 'web-builder-preview'

export type PreviewPayload = {
  templates: Template[]
  activeTemplateId: string
  theme: Theme
  /** JWT pour afficher les images S3 dans la fenêtre d’aperçu. */
  accessToken?: string | null
  pageContext?: { websiteId: string; pageId: string } | null
}

export function writePreviewPayload(): void {
  const state = useEditorStore.getState()
  const payload: PreviewPayload = {
    templates: state.templates,
    activeTemplateId: state.activeTemplateId,
    theme: state.theme,
    accessToken: getBuilderAccessToken(),
    pageContext: state.pageContext,
  }
  sessionStorage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(payload))
}

export function readPreviewPayload(): PreviewPayload | null {
  try {
    const raw = sessionStorage.getItem(PREVIEW_STORAGE_KEY)
    if (!raw) return null
    return JSON.parse(raw) as PreviewPayload
  } catch {
    return null
  }
}

export function openPreviewWindow(): void {
  writePreviewPayload()
  const url = `${window.location.origin}${window.location.pathname}#/preview`
  window.open(url, '_blank', 'noopener,noreferrer')
}
