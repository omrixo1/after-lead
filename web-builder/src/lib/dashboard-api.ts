import {
  apiFetch,
  ApiError,
  buildQuery,
  setBuilderAccessToken,
  useMockSources,
} from '@/lib/api'
import {
  fetchHandoffPayload,
  postPageSaveToDashboard,
  waitForDashboardInit,
} from '@/lib/builder-bridge'
import { requestFreshTokenFromDashboard } from '@/lib/builder-token-bridge'
import {
  applyWebsiteNameToSections,
  bundleToEditorState,
  coerceTheme,
  normalizeStoredSections,
  type PageInitBundle,
  type StoredPageContent,
} from '@/lib/page-content'
import { applyBuilderRouteAuth, parseBuilderRoute, replaceBuilderRoute } from '@/lib/builder-route'
import type { Template, Theme } from '@/types'

const DASHBOARD_API_BASE =
  (
    (import.meta as { env?: Record<string, string | undefined> }).env
      ?.VITE_DASHBOARD_API_URL as string | undefined
  )?.replace(/\/$/, '') ?? ''

/** État runtime éditeur (multi-templates en mémoire — jamais persisté tel quel). */
export type PageEditorPayload = {
  templates: Template[]
  activeTemplateId: string
  theme: Theme
}

async function mockRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${DASHBOARD_API_BASE}${path}`, init)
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

  if (!text.trim()) return undefined as T

  try {
    return JSON.parse(text) as T
  } catch {
    throw new Error('Réponse invalide du dashboard.')
  }
}

export type DashboardCatalogProduct = {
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
}

export type DashboardCollection = {
  id: string
  title: string
  handle: string
  productIds: string[]
  parentId?: string | null
}

export type DashboardStorePage = {
  id: string
  websiteId: string
  name: string
  type: 'system' | 'landing'
  systemKey?: 'home' | 'product' | 'cart' | 'collection'
  slug: string
  status: 'draft' | 'published'
  updatedAt: string
}

type ApiStorePage = {
  id: string
  websiteId: string
  name: string
  type: string
  systemKey: string | null
  slug: string
  status: string
  updatedAt: string
}

function mapStorePage(row: ApiStorePage): DashboardStorePage {
  return {
    id: row.id,
    websiteId: row.websiteId,
    name: row.name,
    type: row.type === 'SYSTEM' ? 'system' : 'landing',
    systemKey:
      row.systemKey === 'home' ||
      row.systemKey === 'product' ||
      row.systemKey === 'cart' ||
      row.systemKey === 'collection'
        ? row.systemKey
        : undefined,
    slug: row.slug,
    status: row.status === 'PUBLISHED' ? 'published' : 'draft',
    updatedAt: row.updatedAt,
  }
}

const SYSTEM_PAGE_ORDER = ['home', 'product', 'collection', 'cart'] as const

export function sortWebsitePages(pages: DashboardStorePage[]): DashboardStorePage[] {
  return [...pages].sort((a, b) => {
    const aIdx = a.systemKey ? SYSTEM_PAGE_ORDER.indexOf(a.systemKey) : -1
    const bIdx = b.systemKey ? SYSTEM_PAGE_ORDER.indexOf(b.systemKey) : -1
    if (aIdx >= 0 && bIdx >= 0) return aIdx - bIdx
    if (aIdx >= 0) return -1
    if (bIdx >= 0) return 1
    return a.name.localeCompare(b.name, 'fr')
  })
}

export function fetchWebsitePages(websiteId: string): Promise<DashboardStorePage[]> {
  if (useMockSources()) {
    return mockRequest<DashboardStorePage[]>(`/mock-api/websites/${websiteId}/pages`).then(
      sortWebsitePages,
    )
  }
  return apiFetch<ApiStorePage[]>(`/websites/${websiteId}/pages`).then((rows) =>
    sortWebsitePages(rows.map(mapStorePage)),
  )
}

export async function switchBuilderPage(pageId: string): Promise<PageEditorPayload> {
  const route = parseBuilderRoute()
  if (!route) {
    throw new Error('URL builder invalide.')
  }
  replaceBuilderRoute(route.websiteId, pageId)
  return fetchPageContent(pageId, { preferDashboardHandshake: false })
}

type ApiProduct = {
  id: string
  title: string
  handle: string
  salePrice: number | string
  compareAtPrice?: number | string | null
  currency: string
  images: string[]
  inStock: boolean
  stockQty: number
  collectionIds: string[]
}

type ApiCollection = {
  id: string
  title: string
  handle: string
  productIds: string[]
}

function coercePrice(value: number | string): number {
  const num = typeof value === 'string' ? Number(value.replace(',', '.')) : value
  return Number.isFinite(num) ? num : 0
}

function mapProduct(row: ApiProduct): DashboardCatalogProduct {
  return {
    id: row.id,
    title: row.title,
    handle: row.handle,
    price: coercePrice(row.salePrice),
    compareAtPrice:
      row.compareAtPrice != null ? coercePrice(row.compareAtPrice) : undefined,
    currency: 'TND',
    images: row.images ?? [],
    inStock: row.inStock,
    stockQty: row.stockQty,
    collectionIds: row.collectionIds ?? [],
  }
}

function mapCollection(row: ApiCollection): DashboardCollection {
  return {
    id: row.id,
    title: row.title,
    handle: row.handle,
    productIds: row.productIds ?? [],
  }
}

async function fetchAllCatalogProducts(): Promise<DashboardCatalogProduct[]> {
  const items: DashboardCatalogProduct[] = []
  let cursor: string | undefined
  do {
    const suffix = buildQuery({ cursor, limit: 100 })
    const page = await apiFetch<{
      data: ApiProduct[]
      nextCursor: string | null
      hasMore: boolean
    }>(`/storefront/products${suffix}`)
    items.push(...page.data.map(mapProduct))
    cursor = page.nextCursor ?? undefined
    if (!page.hasMore) break
  } while (cursor)
  return items
}

async function fetchAllCatalogCollections(): Promise<DashboardCollection[]> {
  const items: DashboardCollection[] = []
  let cursor: string | undefined
  do {
    const suffix = buildQuery({ cursor, limit: 100 })
    const page = await apiFetch<{
      data: ApiCollection[]
      nextCursor: string | null
      hasMore: boolean
    }>(`/storefront/collections${suffix}`)
    items.push(...page.data.map(mapCollection))
    cursor = page.nextCursor ?? undefined
    if (!page.hasMore) break
  } while (cursor)
  return items
}

export function fetchCatalogProducts(): Promise<DashboardCatalogProduct[]> {
  if (useMockSources()) {
    return mockRequest<DashboardCatalogProduct[]>('/mock-api/catalog/products')
  }
  return fetchAllCatalogProducts()
}

export function fetchCatalogCollections(): Promise<DashboardCollection[]> {
  if (useMockSources()) {
    return mockRequest<DashboardCollection[]>('/mock-api/catalog/collections')
  }
  return fetchAllCatalogCollections()
}

function initBundleToEditorPayload(bundle: PageInitBundle): PageEditorPayload {
  return bundleToEditorState(bundle)
}

async function loadPageFromApi(websiteId: string, pageId: string): Promise<PageEditorPayload> {
  const [page, website] = await Promise.all([
    apiFetch<{ name: string; draftContent: unknown }>(
      `/websites/${websiteId}/pages/${pageId}`,
    ),
    apiFetch<{ name: string; theme: unknown }>(`/websites/${websiteId}`),
  ])

  void Promise.all([fetchCatalogProducts(), fetchCatalogCollections()]).catch(() => {
    /* catalogue optionnel pour l’éditeur */
  })

  let sections = normalizeStoredSections(page.draftContent)
  if (website.name?.trim()) {
    sections = applyWebsiteNameToSections(sections, website.name)
  }

  return initBundleToEditorPayload({
    sections,
    theme: coerceTheme(website.theme),
    pageName: page.name,
  })
}

export async function fetchPageContent(
  pageId: string,
  options?: { preferDashboardHandshake?: boolean },
): Promise<PageEditorPayload> {
  applyBuilderRouteAuth()
  const route = parseBuilderRoute()

  if (options?.preferDashboardHandshake !== false && route) {
    try {
      const bundle = await waitForDashboardInit(pageId)
      return initBundleToEditorPayload(bundle)
    } catch {
      if (route.handoffId && route.erpOrigin) {
        try {
          const bundle = await fetchHandoffPayload(route.handoffId, route.erpOrigin)
          return initBundleToEditorPayload(bundle)
        } catch {
          /* handoff HTTP indisponible */
        }
      }

      if (route.websiteId && !useMockSources()) {
        try {
          await requestFreshTokenFromDashboard()
          return await loadPageFromApi(route.websiteId, pageId)
        } catch (apiErr) {
          if (apiErr instanceof ApiError && apiErr.status === 401) {
            const fresh = await requestFreshTokenFromDashboard()
            if (fresh) {
              try {
                return await loadPageFromApi(route.websiteId, pageId)
              } catch (retryErr) {
                apiErr = retryErr
              }
            }
          }
          const message =
            apiErr instanceof ApiError
              ? apiErr.message
              : apiErr instanceof Error
                ? apiErr.message
                : 'Chargement API impossible.'
          if (
            apiErr instanceof ApiError &&
            apiErr.status === 401 &&
            /session|révoquée|expirée|reconnectez/i.test(message)
          ) {
            throw new Error(
              'Session expirée — fermez cet onglet, reconnectez-vous au dashboard After Lead, puis rouvrez le builder depuis « Mes sites ».',
            )
          }
          throw new Error(message)
        }
      }

      throw new Error(
        'Impossible de charger la page — vérifiez que le backend tourne et que vous êtes connecté.',
      )
    }
  }

  if (route?.handoffId && route.erpOrigin) {
    const bundle = await fetchHandoffPayload(route.handoffId, route.erpOrigin)
    return initBundleToEditorPayload(bundle)
  }

  if (route?.websiteId && !useMockSources()) {
    return loadPageFromApi(route.websiteId, pageId)
  }

  if (route?.websiteId && DASHBOARD_API_BASE) {
    const page = await mockRequest<{ name: string; draftContent: unknown }>(
      `/websites/${route.websiteId}/pages/${pageId}`,
    )
    const website = await mockRequest<{ theme: unknown }>(`/websites/${route.websiteId}`)
    return initBundleToEditorPayload({
      sections: normalizeStoredSections(page.draftContent),
      theme: coerceTheme(website.theme),
      pageName: page.name,
    })
  }

  const legacy = await mockRequest<unknown>(`/mock-api/pages/${pageId}/content`)
  const sections = normalizeStoredSections(legacy)
  const theme = isRecord(legacy) && legacy.theme ? coerceTheme(legacy.theme) : coerceTheme(null)
  return initBundleToEditorPayload({ sections, theme })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object' && !Array.isArray(value)
}

export type SavePageResult = { ok: true } | { ok: false; message: string }

export async function savePageContent(
  pageId: string,
  content: StoredPageContent,
  theme?: Theme,
): Promise<SavePageResult> {
  postPageSaveToDashboard(pageId, content, theme)
  const route = parseBuilderRoute()

  if (route?.websiteId && !useMockSources()) {
    try {
      await apiFetch(`/websites/${route.websiteId}/pages/${pageId}`, {
        method: 'PATCH',
        body: JSON.stringify({ draftContent: content }),
      })
      if (theme) {
        await apiFetch(`/websites/${route.websiteId}/theme`, {
          method: 'PATCH',
          body: JSON.stringify({ theme }),
        })
      }
      return { ok: true }
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Sauvegarde impossible.'
      return { ok: false, message }
    }
  }

  if (route?.websiteId && DASHBOARD_API_BASE) {
    try {
      await mockRequest(`/websites/${route.websiteId}/pages/${pageId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ draftContent: content }),
      })
      if (theme) {
        await mockRequest(`/websites/${route.websiteId}/theme`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ theme }),
        })
      }
      return { ok: true }
    } catch {
      /* postMessage fallback */
    }
  }

  try {
    await mockRequest(`/mock-api/pages/${pageId}/content`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(content),
    })
    return { ok: true }
  } catch {
    return { ok: true }
  }
}

export async function publishPage(pageId: string): Promise<SavePageResult> {
  const route = parseBuilderRoute()
  if (!route?.websiteId) {
    return { ok: false, message: 'Contexte page manquant.' }
  }

  if (useMockSources()) {
    return { ok: false, message: 'Publication indisponible en mode mock.' }
  }

  try {
    await apiFetch(`/websites/${route.websiteId}/pages/${pageId}/publish`, {
      method: 'POST',
    })
    return { ok: true }
  } catch (err) {
    const message = err instanceof ApiError ? err.message : 'Publication impossible.'
    return { ok: false, message }
  }
}

export { DASHBOARD_API_BASE, setBuilderAccessToken }
