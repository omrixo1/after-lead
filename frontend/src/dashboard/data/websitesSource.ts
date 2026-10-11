import * as mockStore from '@/dashboard/mock-api/server-store'
import { scheduleMockStoreSync } from '@/dashboard/mock-api/mock-store-sync'
import { buildQuery, dashboardFetch } from '@/dashboard/lib/dashboard-fetch'
import { websiteStatusFromApi } from '@/dashboard/lib/status-mappers'
import { type CursorPage, useMockSources } from '@/dashboard/lib/source-config'
import type { Website } from '@/dashboard/data/types'
import { ApiError } from '@/lib/api'

export type ListWebsitesParams = {
  cursor?: string
  limit?: number
  q?: string
  status?: Website['status'] | 'all'
}

type ApiWebsiteListItem = {
  id: string
  name: string
  subdomain: string
  status: string
  updatedAt: string
  theme?: Record<string, unknown>
}

type ApiWebsiteDetail = ApiWebsiteListItem & {
  theme: Record<string, unknown> | null
}

function mapWebsite(row: ApiWebsiteListItem | ApiWebsiteDetail): Website {
  return {
    id: row.id,
    name: row.name,
    subdomain: row.subdomain,
    status: websiteStatusFromApi(row.status),
    theme: 'theme' in row && row.theme ? (row.theme as Record<string, unknown>) : undefined,
    updatedAt: row.updatedAt,
  }
}

function apiErrorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message
  if (err instanceof Error) return err.message
  return 'Erreur inattendue'
}

async function fetchAllWebsites(): Promise<Website[]> {
  const items: Website[] = []
  let cursor: string | undefined
  do {
    const page = await listWebsitesPage({ cursor, limit: 100 })
    items.push(...page.data)
    cursor = page.nextCursor ?? undefined
    if (!page.hasMore) break
  } while (cursor)
  return items
}

export async function listWebsitesPage(
  params: ListWebsitesParams = {},
): Promise<CursorPage<Website>> {
  if (useMockSources()) {
    const rows = await mockStore.listWebsites()
    return { data: rows, nextCursor: null, hasMore: false, total: rows.length }
  }

  const suffix = buildQuery({
    cursor: params.cursor,
    limit: params.limit ?? 50,
    q: params.q,
    status:
      params.status && params.status !== 'all'
        ? params.status === 'published'
          ? 'PUBLISHED'
          : 'DRAFT'
        : undefined,
  })
  const res = await dashboardFetch<CursorPage<ApiWebsiteListItem>>(`/websites${suffix}`)
  return {
    data: res.data.map(mapWebsite),
    nextCursor: res.nextCursor,
    hasMore: res.hasMore,
    total: res.total,
  }
}

export async function listWebsites(): Promise<Website[]> {
  if (useMockSources()) return mockStore.listWebsites()
  return fetchAllWebsites()
}

export async function getWebsite(id: string): Promise<Website | null> {
  if (useMockSources()) return mockStore.getWebsite(id) ?? null

  try {
    const row = await dashboardFetch<ApiWebsiteDetail>(`/websites/${id}`)
    return mapWebsite(row)
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null
    throw new Error(apiErrorMessage(err))
  }
}

export async function saveWebsiteTheme(
  websiteId: string,
  theme: Record<string, unknown>,
): Promise<void> {
  if (useMockSources()) {
    const ok = mockStore.saveWebsiteTheme(websiteId, theme)
    if (!ok) throw new Error('Site introuvable')
    scheduleMockStoreSync()
    return
  }

  try {
    await dashboardFetch(`/websites/${websiteId}/theme`, {
      method: 'PATCH',
      body: JSON.stringify({ theme }),
    })
  } catch (err) {
    throw new Error(apiErrorMessage(err))
  }
}

export type WebsitePresetSummary = {
  id: string
  name: string
  description: string
  previewImage: string
}

export async function listWebsitePresets(): Promise<WebsitePresetSummary[]> {
  if (useMockSources()) {
    const { MOCK_WEBSITE_PRESET_SUMMARIES } = await import(
      '@/dashboard/data/website-presets-catalog'
    )
    return MOCK_WEBSITE_PRESET_SUMMARIES
  }
  return dashboardFetch<WebsitePresetSummary[]>('/websites/presets')
}

export async function createWebsite(input: {
  name: string
  subdomain: string
  presetId?: string
}): Promise<Website> {
  if (useMockSources()) {
    try {
      const website = mockStore.createWebsite(input)
      scheduleMockStoreSync()
      return website
    } catch (e) {
      if (e instanceof Error && e.message === 'Subdomain taken') {
        throw new Error('Ce sous-domaine est déjà utilisé.')
      }
      throw e
    }
  }

  try {
    const body: Record<string, string> = {
      name: input.name,
      subdomain: input.subdomain,
    }
    if (input.presetId?.trim()) body.presetId = input.presetId.trim()

    const row = await dashboardFetch<ApiWebsiteDetail>('/websites', {
      method: 'POST',
      body: JSON.stringify(body),
    })
    return mapWebsite(row)
  } catch (err) {
    throw new Error(apiErrorMessage(err))
  }
}

export async function updateWebsite(id: string, patch: Partial<Website>): Promise<Website> {
  if (useMockSources()) {
    if (patch.subdomain && mockStore.subdomainTaken(patch.subdomain, id)) {
      throw new Error('Ce sous-domaine est déjà utilisé.')
    }
    const website = mockStore.updateWebsite(id, patch)
    if (!website) throw new Error('Site introuvable')
    scheduleMockStoreSync()
    return website
  }

  const body: Record<string, unknown> = {}
  if (patch.name !== undefined) body.name = patch.name
  if (patch.subdomain !== undefined) body.subdomain = patch.subdomain

  try {
    const row = await dashboardFetch<ApiWebsiteDetail>(`/websites/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    })
    return mapWebsite(row)
  } catch (err) {
    throw new Error(apiErrorMessage(err))
  }
}

export async function deleteWebsite(id: string): Promise<void> {
  if (useMockSources()) {
    mockStore.deleteWebsite(id)
    scheduleMockStoreSync()
    return
  }

  try {
    await dashboardFetch(`/websites/${id}`, { method: 'DELETE' })
  } catch (err) {
    throw new Error(apiErrorMessage(err))
  }
}

export async function duplicateWebsite(id: string): Promise<Website> {
  if (useMockSources()) {
    const website = mockStore.duplicateWebsite(id)
    if (!website) throw new Error('Site introuvable.')
    scheduleMockStoreSync()
    return website
  }

  try {
    const row = await dashboardFetch<ApiWebsiteDetail>(`/websites/${id}/duplicate`, {
      method: 'POST',
    })
    return mapWebsite(row)
  } catch (err) {
    throw new Error(apiErrorMessage(err))
  }
}

export function websitePreviewUrl(subdomain: string): string {
  return `https://${subdomain}.afterlead.tn`
}

export function builderPageUrl(websiteId: string, pageId: string): string {
  const base =
    (import.meta.env.VITE_WEB_BUILDER_URL as string | undefined)?.replace(/\/$/, '') ??
    'http://localhost:3005'
  return `${base}/#/builder/${websiteId}/${pageId}`
}
