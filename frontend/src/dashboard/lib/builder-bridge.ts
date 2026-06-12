import { listCollections, listProducts } from '@/dashboard/data/catalogSource'
import {
  getPage,
  getPageContent,
  listPages,
  registerPageWebsite,
  savePageContent,
} from '@/dashboard/data/pagesSource'
import { getWebsite, saveWebsiteTheme } from '@/dashboard/data/websitesSource'
import { builderPageUrl } from '@/dashboard/data/websitesSource'
import type { Collection, PageEditorContent, Product } from '@/dashboard/data/types'
import { applyWebsiteNameToPageContent, DEFAULT_WEBSITE_THEME, makeId } from '@/dashboard/data/seed'
import { flushMockStoreSync, scheduleMockStoreSync } from '@/dashboard/mock-api/mock-store-sync'
import { useMockSources } from '@/dashboard/lib/source-config'
import { getStoredToken } from '@/auth/token-storage'
import { refreshAccessToken } from '@/lib/auth-refresh'

export const BUILDER_READY_MESSAGE = 'afterlead-builder-ready'
export const BUILDER_INIT_MESSAGE = 'afterlead-builder-init'
export const BUILDER_SAVE_MESSAGE = 'afterlead-builder-save-page'
export const BUILDER_TOKEN_REQUEST = 'afterlead-builder-token-request'
export const BUILDER_TOKEN_RESPONSE = 'afterlead-builder-token-response'

export type BuilderInitPayload = {
  websiteId: string
  pageId: string
  content: PageEditorContent
  theme: Record<string, unknown>
  pageName: string
  accessToken: string | null
  catalog: {
    products: Product[]
    collections: Collection[]
  }
}

const browserHandoffs = new Map<string, BuilderInitPayload>()

function builderOrigin(): string {
  const raw =
    (import.meta.env.VITE_WEB_BUILDER_URL as string | undefined)?.replace(/\/$/, '') ??
    'http://localhost:3005'
  return new URL(raw).origin
}

function normalizeSavedContent(raw: unknown): PageEditorContent {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>
    if (Array.isArray(obj.sections)) {
      return { sections: obj.sections as PageEditorContent['sections'] }
    }
  }
  return { sections: [] }
}

function stashBrowserHandoff(payload: BuilderInitPayload): string {
  const id = makeId('handoff')
  browserHandoffs.set(id, payload)
  window.setTimeout(() => browserHandoffs.delete(id), 5 * 60 * 1000)
  return id
}

export function takeBrowserHandoff(id: string): BuilderInitPayload | null {
  const payload = browserHandoffs.get(id)
  browserHandoffs.delete(id)
  return payload ?? null
}

async function resolveAccessTokenForBuilder(): Promise<string | null> {
  const refreshed = await refreshAccessToken()
  return refreshed ?? getStoredToken()
}

async function buildInitPayload(
  websiteId: string,
  pageId: string,
): Promise<BuilderInitPayload | null> {
  registerPageWebsite(pageId, websiteId)

  const [content, page, website, products, collections] = await Promise.all([
    getPageContent(pageId),
    getPage(pageId),
    getWebsite(websiteId),
    listProducts(),
    listCollections(),
  ])
  if (!content || !page) return null

  const brandedContent = website?.name
    ? applyWebsiteNameToPageContent(content, website.name)
    : content

  return {
    websiteId,
    pageId,
    content: brandedContent,
    theme: website?.theme ?? DEFAULT_WEBSITE_THEME,
    pageName: page.name,
    accessToken: await resolveAccessTokenForBuilder(),
    catalog: { products, collections },
  }
}

function pushInitToBuilder(win: Window, init: BuilderInitPayload) {
  win.postMessage(
    {
      type: BUILDER_INIT_MESSAGE,
      pageId: init.pageId,
      content: init.content,
      theme: init.theme,
      pageName: init.pageName,
      accessToken: init.accessToken,
      catalog: init.catalog,
    },
    builderOrigin(),
  )
}

async function registerServerHandoff(
  handoffId: string,
  payload: BuilderInitPayload,
): Promise<void> {
  try {
    await fetch('/mock-api/builder-handoff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: handoffId,
        websiteId: payload.websiteId,
        pageId: payload.pageId,
        content: payload.content,
        theme: payload.theme,
        pageName: payload.pageName,
        accessToken: payload.accessToken,
        catalog: payload.catalog,
      }),
    })
  } catch {
    /* repli postMessage / API directe */
  }
}

export async function resolveHomePageId(websiteId: string): Promise<string> {
  const pages = await listPages(websiteId)
  const home =
    pages.find((p) => p.systemKey === 'home') ??
    pages.find((p) => p.slug === '/') ??
    pages[0]
  if (!home) {
    throw new Error('Aucune page pour ce site.')
  }
  return home.id
}

/** Ouvre le builder sur la page d’accueil du site. */
export async function openBuilderWebsite(websiteId: string): Promise<void> {
  await openBuilderPage(websiteId, await resolveHomePageId(websiteId))
}

export async function openBuilderPage(websiteId: string, pageId: string): Promise<void> {
  registerPageWebsite(pageId, websiteId)

  const payload = await buildInitPayload(websiteId, pageId)
  if (!payload) {
    throw new Error('Contenu de page introuvable.')
  }

  const handoffId = stashBrowserHandoff(payload)
  await registerServerHandoff(handoffId, payload)
  if (useMockSources()) {
    await flushMockStoreSync()
  }

  const erp = encodeURIComponent(window.location.origin)
  const token = payload.accessToken ? encodeURIComponent(payload.accessToken) : ''
  const tokenQs = token ? `&token=${token}` : ''
  const url = `${builderPageUrl(websiteId, pageId)}?handoff=${encodeURIComponent(handoffId)}&erp=${erp}${tokenQs}`

  const win = window.open(url, 'afterlead_builder')
  if (!win) {
    throw new Error('Popup bloqué — autorisez les fenêtres popup pour After Lead.')
  }

  const push = () => pushInitToBuilder(win, payload)
  push()
  const interval = window.setInterval(push, 300)
  window.setTimeout(() => window.clearInterval(interval), 10_000)
}

export function registerBuilderBridgeListeners(): () => void {
  const onMessage = (event: MessageEvent) => {
    if (event.origin !== builderOrigin()) return
    const data = event.data as {
      type?: string
      pageId?: string
      handoffId?: string
      websiteId?: string
      content?: unknown
      theme?: Record<string, unknown>
    }

    if (data?.type === BUILDER_TOKEN_REQUEST) {
      const target = event.source as Window | null
      if (!target) return
      void (async () => {
        const accessToken = await resolveAccessTokenForBuilder()
        target.postMessage(
          { type: BUILDER_TOKEN_RESPONSE, accessToken },
          builderOrigin(),
        )
      })()
      return
    }

    if (data?.type === BUILDER_READY_MESSAGE && data.pageId) {
      const readyPageId = data.pageId
      const readyWebsiteId = data.websiteId
      const readyHandoffId = data.handoffId
      void (async () => {
        const target = event.source as Window | null
        if (!target) return

        let init: BuilderInitPayload | null = null
        if (readyWebsiteId) {
          init = await buildInitPayload(readyWebsiteId, readyPageId)
        }
        if (!init && readyHandoffId) {
          init = takeBrowserHandoff(readyHandoffId)
        }
        if (!init) return

        pushInitToBuilder(target, init)
      })()
      return
    }

    if (data?.type === BUILDER_SAVE_MESSAGE && data.pageId && data.content) {
      const pageId = data.pageId
      const websiteId = data.websiteId
      void (async () => {
        if (websiteId) registerPageWebsite(pageId, websiteId)
        await savePageContent(pageId, normalizeSavedContent(data.content))
        if (websiteId && data.theme) {
          await saveWebsiteTheme(websiteId, data.theme)
        }
        if (useMockSources()) scheduleMockStoreSync()
      })()
    }
  }

  window.addEventListener('message', onMessage)
  return () => window.removeEventListener('message', onMessage)
}

export type { Collection, PageEditorContent, Product }
