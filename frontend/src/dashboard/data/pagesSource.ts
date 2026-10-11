import * as mockStore from '@/dashboard/mock-api/server-store'
import { scheduleMockStoreSync } from '@/dashboard/mock-api/mock-store-sync'
import { dashboardFetch } from '@/dashboard/lib/dashboard-fetch'
import {
  pageStatusFromApi,
  pageSystemKeyFromApi,
  pageTypeFromApi,
} from '@/dashboard/lib/status-mappers'
import { useMockSources } from '@/dashboard/lib/source-config'
import type { PageEditorContent, StorePage } from '@/dashboard/data/types'
import { ApiError } from '@/lib/api'

type ApiPageListItem = {
  id: string
  websiteId: string
  name: string
  type: string
  systemKey: string | null
  slug: string
  status: string
  updatedAt: string
}

type ApiPageDetail = ApiPageListItem & {
  draftContent: PageEditorContent
}

const pageWebsiteIndex = new Map<string, string>()

export function registerPageWebsite(pageId: string, websiteId: string): void {
  pageWebsiteIndex.set(pageId, websiteId)
}

function indexPages(websiteId: string, pages: StorePage[]): void {
  for (const page of pages) {
    pageWebsiteIndex.set(page.id, websiteId)
  }
}

function mapPage(row: ApiPageListItem | ApiPageDetail): StorePage {
  return {
    id: row.id,
    websiteId: row.websiteId,
    name: row.name,
    type: pageTypeFromApi(row.type),
    systemKey: pageSystemKeyFromApi(row.systemKey),
    slug: row.slug,
    status: pageStatusFromApi(row.status),
    updatedAt: row.updatedAt,
  }
}

function apiErrorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message
  if (err instanceof Error) return err.message
  return 'Erreur inattendue'
}

async function resolveWebsiteId(pageId: string): Promise<string> {
  const cached = pageWebsiteIndex.get(pageId)
  if (cached) return cached

  const fromMock = mockStore.getPage(pageId)
  if (fromMock) {
    pageWebsiteIndex.set(pageId, fromMock.websiteId)
    return fromMock.websiteId
  }

  throw new Error('Contexte site manquant — rechargez la liste des pages.')
}

export async function listPages(websiteId: string): Promise<StorePage[]> {
  if (useMockSources()) {
    const pages = await mockStore.listPages(websiteId)
    indexPages(websiteId, pages)
    return pages
  }

  const rows = await dashboardFetch<ApiPageListItem[]>(`/websites/${websiteId}/pages`)
  const pages = rows.map(mapPage)
  indexPages(websiteId, pages)
  return pages
}

export async function getPage(id: string): Promise<StorePage | null> {
  if (useMockSources()) return mockStore.getPage(id) ?? null

  const websiteId = await resolveWebsiteId(id).catch(() => null)
  if (!websiteId) return null

  try {
    const row = await dashboardFetch<ApiPageDetail>(`/websites/${websiteId}/pages/${id}`)
    const page = mapPage(row)
    pageWebsiteIndex.set(page.id, page.websiteId)
    return page
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null
    throw new Error(apiErrorMessage(err))
  }
}

export async function createLandingPage(
  websiteId: string,
  input: { name: string; slug: string },
): Promise<StorePage> {
  if (useMockSources()) {
    const page = mockStore.createLandingPage(websiteId, input)
    scheduleMockStoreSync()
    registerPageWebsite(page.id, websiteId)
    return page
  }

  try {
    const row = await dashboardFetch<ApiPageDetail>(`/websites/${websiteId}/pages`, {
      method: 'POST',
      body: JSON.stringify({ name: input.name, slug: input.slug }),
    })
    const page = mapPage(row)
    registerPageWebsite(page.id, websiteId)
    return page
  } catch (err) {
    throw new Error(apiErrorMessage(err))
  }
}

export async function updatePage(id: string, patch: Partial<StorePage>): Promise<StorePage> {
  if (useMockSources()) {
    const page = mockStore.updatePage(id, patch)
    if (!page) throw new Error('Page introuvable')
    scheduleMockStoreSync()
    return page
  }

  const websiteId = await resolveWebsiteId(id)

  if (patch.status === 'published' || patch.status === 'draft') {
    const current = await getPage(id)
    if (!current) throw new Error('Page introuvable')
    const endpoint =
      patch.status === 'published'
        ? `/websites/${websiteId}/pages/${id}/publish`
        : `/websites/${websiteId}/pages/${id}/unpublish`
    try {
      const row = await dashboardFetch<ApiPageDetail>(endpoint, { method: 'POST' })
      return mapPage(row)
    } catch (err) {
      throw new Error(apiErrorMessage(err))
    }
  }

  const body: Record<string, unknown> = {}
  if (patch.name !== undefined) body.name = patch.name
  if (patch.slug !== undefined) body.slug = patch.slug

  try {
    const row = await dashboardFetch<ApiPageDetail>(`/websites/${websiteId}/pages/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    })
    return mapPage(row)
  } catch (err) {
    throw new Error(apiErrorMessage(err))
  }
}

export async function deletePage(id: string): Promise<void> {
  if (useMockSources()) {
    mockStore.deletePage(id)
    scheduleMockStoreSync()
    return
  }

  const websiteId = await resolveWebsiteId(id)
  try {
    await dashboardFetch(`/websites/${websiteId}/pages/${id}`, { method: 'DELETE' })
    pageWebsiteIndex.delete(id)
  } catch (err) {
    throw new Error(apiErrorMessage(err))
  }
}

export async function duplicatePage(id: string): Promise<StorePage> {
  if (useMockSources()) {
    const page = mockStore.duplicatePage(id)
    if (!page) throw new Error('Page introuvable')
    scheduleMockStoreSync()
    return page
  }

  const websiteId = await resolveWebsiteId(id)
  try {
    const row = await dashboardFetch<ApiPageDetail>(
      `/websites/${websiteId}/pages/${id}/duplicate`,
      { method: 'POST' },
    )
    const page = mapPage(row)
    registerPageWebsite(page.id, websiteId)
    return page
  } catch (err) {
    throw new Error(apiErrorMessage(err))
  }
}

export async function getPageContent(pageId: string): Promise<PageEditorContent | null> {
  if (useMockSources()) return mockStore.getPageContent(pageId)

  const websiteId = await resolveWebsiteId(pageId).catch(() => null)
  if (!websiteId) return null

  try {
    const row = await dashboardFetch<ApiPageDetail>(`/websites/${websiteId}/pages/${pageId}`)
    return row.draftContent ?? { sections: [] }
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null
    throw new Error(apiErrorMessage(err))
  }
}

export async function savePageContent(
  pageId: string,
  content: PageEditorContent,
): Promise<void> {
  if (useMockSources()) {
    const ok = mockStore.savePageContent(pageId, content)
    if (!ok) throw new Error('Page introuvable')
    scheduleMockStoreSync()
    return
  }

  const websiteId = await resolveWebsiteId(pageId)
  try {
    await dashboardFetch(`/websites/${websiteId}/pages/${pageId}`, {
      method: 'PATCH',
      body: JSON.stringify({ draftContent: content }),
    })
  } catch (err) {
    throw new Error(apiErrorMessage(err))
  }
}
