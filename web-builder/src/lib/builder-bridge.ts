import { setBuilderAccessToken } from '@/lib/builder-auth-token'
import type { PageInitBundle, StoredPageContent } from '@/lib/page-content'
import { coerceTheme, normalizeStoredSections } from '@/lib/page-content'
import { parseBuilderRoute } from '@/lib/builder-route'
import type { Collection, Product } from '@/products/types'
import type { Theme } from '@/types'

export const BUILDER_READY_MESSAGE = 'afterlead-builder-ready'
export const BUILDER_INIT_MESSAGE = 'afterlead-builder-init'
export const BUILDER_SAVE_MESSAGE = 'afterlead-builder-save-page'
type BridgeCatalog = {
  products: Array<{
    id: string
    title: string
    price: number
    compareAtPrice?: number
    currency: 'TND'
    images: string[]
    inStock: boolean
    stockQty?: number
    collectionIds: string[]
    handle: string
  }>
  collections: Collection[]
}

type HandoffResponse = {
  pageId: string
  content: StoredPageContent | unknown
  theme?: unknown
  pageName?: string
  accessToken?: string | null
  catalog: BridgeCatalog
}

let bridgedCatalog: { products: Product[]; collections: Collection[] } | null = null

export function erpDashboardOrigin(): string {
  const route = parseBuilderRoute()
  if (route?.erpOrigin) return route.erpOrigin

  const raw =
    (import.meta.env.VITE_DASHBOARD_API_URL as string | undefined)?.replace(/\/$/, '') ??
    'http://localhost:3003'
  return new URL(raw).origin
}

export function setBridgedCatalog(catalog: BridgeCatalog | null): void {
  if (!catalog) {
    bridgedCatalog = null
    return
  }
  bridgedCatalog = {
    products: catalog.products.map((p) => ({
      id: p.id,
      title: p.title,
      price: p.price,
      compareAtPrice: p.compareAtPrice,
      currency: p.currency,
      image: p.images[0] ?? '',
      images: p.images,
      inStock: p.inStock,
      stockQty: p.stockQty,
      collectionIds: p.collectionIds,
      handle: p.handle,
    })),
    collections: catalog.collections,
  }
}

export function readBridgeCatalog(): { products: Product[]; collections: Collection[] } | null {
  return bridgedCatalog
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const text = await res.text()
  if (!res.ok) {
    let message = `HTTP ${res.status}`
    try {
      const body = JSON.parse(text) as { error?: string }
      if (body.error) message = body.error
    } catch {
      if (text.trimStart().startsWith('<')) {
        message = 'Mock API dashboard indisponible.'
      }
    }
    throw new Error(message)
  }
  try {
    return JSON.parse(text) as T
  } catch {
    throw new Error('Réponse invalide du dashboard.')
  }
}

function handoffToBundle(data: HandoffResponse): PageInitBundle {
  return {
    sections: normalizeStoredSections(data.content),
    theme: coerceTheme(data.theme),
    pageName: data.pageName,
  }
}

export async function fetchHandoffPayload(
  handoffId: string,
  erpOrigin: string,
): Promise<PageInitBundle> {
  const res = await fetch(`${erpOrigin}/mock-api/builder-handoff/${encodeURIComponent(handoffId)}`)
  const data = await parseJsonResponse<HandoffResponse>(res)
  if (data.catalog) setBridgedCatalog(data.catalog)
  setBuilderAccessToken(data.accessToken ?? null)
  return handoffToBundle(data)
}

function signalBuilderReady(pageId: string): void {
  const route = parseBuilderRoute()
  const erp = erpDashboardOrigin()
  window.opener?.postMessage(
    {
      type: BUILDER_READY_MESSAGE,
      pageId,
      websiteId: route?.websiteId,
      handoffId: route?.handoffId,
    },
    erp,
  )
}

/** Attend l’init poussée par le dashboard (postMessage) — méthode principale. */
export function waitForDashboardInit(pageId: string, timeoutMs = 8_000): Promise<PageInitBundle> {
  return new Promise((resolve, reject) => {
    const erp = erpDashboardOrigin()

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== erp) return
      const data = event.data as {
        type?: string
        pageId?: string
        content?: unknown
        theme?: unknown
        pageName?: string
        catalog?: BridgeCatalog
        accessToken?: string | null
      }
      if (data?.type !== BUILDER_INIT_MESSAGE || data.pageId !== pageId || data.content == null) {
        return
      }
      window.clearTimeout(timeout)
      window.clearInterval(readyInterval)
      window.removeEventListener('message', onMessage)
      if (data.catalog) setBridgedCatalog(data.catalog)
      setBuilderAccessToken(data.accessToken ?? null)
      resolve({
        sections: normalizeStoredSections(data.content),
        theme: coerceTheme(data.theme),
        pageName: data.pageName,
      })
    }

    window.addEventListener('message', onMessage)

    const timeout = window.setTimeout(() => {
      window.clearInterval(readyInterval)
      window.removeEventListener('message', onMessage)
      reject(new Error('Handshake dashboard expiré.'))
    }, timeoutMs)

    signalBuilderReady(pageId)
    const readyInterval = window.setInterval(() => signalBuilderReady(pageId), 300)
  })
}

export function postPageSaveToDashboard(
  pageId: string,
  content: StoredPageContent,
  theme?: Theme,
): void {
  const route = parseBuilderRoute()
  window.opener?.postMessage(
    {
      type: BUILDER_SAVE_MESSAGE,
      pageId,
      websiteId: route?.websiteId,
      content,
      theme,
    },
    erpDashboardOrigin(),
  )
}
