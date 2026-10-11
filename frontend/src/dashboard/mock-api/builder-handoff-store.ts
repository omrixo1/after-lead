import { makeId } from '../data/seed'
import type { Collection, PageEditorContent, Product } from '../data/types'

export type BuilderHandoffPayload = {
  websiteId: string
  pageId: string
  content: PageEditorContent
  theme: Record<string, unknown>
  pageName?: string
  accessToken?: string | null
  catalog: {
    products: Product[]
    collections: Collection[]
  }
}

type HandoffEntry = {
  payload: BuilderHandoffPayload
  expiresAt: number
}

const TTL_MS = 5 * 60 * 1000
const handoffs = new Map<string, HandoffEntry>()

function pruneExpired() {
  const now = Date.now()
  for (const [id, entry] of handoffs) {
    if (entry.expiresAt <= now) handoffs.delete(id)
  }
}

export function createBuilderHandoff(
  payload: BuilderHandoffPayload,
  preferredId?: string,
): string {
  pruneExpired()
  const id = preferredId ?? makeId('handoff')
  handoffs.set(id, { payload, expiresAt: Date.now() + TTL_MS })
  return id
}

export function consumeBuilderHandoff(id: string): BuilderHandoffPayload | null {
  pruneExpired()
  const entry = handoffs.get(id)
  if (!entry) return null
  handoffs.delete(id)
  return entry.payload
}
