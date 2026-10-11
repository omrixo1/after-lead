import type { AskAiConversation, AskAiStore } from '@/lib/ask-ai-types'

const STORAGE_PREFIX = 'erp-ask-ai-v1'

export function askAiStorageKey(userId: string, tenantId?: string) {
  const scope = tenantId?.trim() || 'no-tenant'
  return `${STORAGE_PREFIX}:${scope}:${userId}`
}

export function createEmptyAskAiStore(): AskAiStore {
  return {
    version: 1,
    activeConversationId: null,
    conversations: [],
  }
}

export function loadAskAiStore(key: string): AskAiStore {
  if (typeof window === 'undefined') return createEmptyAskAiStore()
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return createEmptyAskAiStore()
    const parsed = JSON.parse(raw) as Partial<AskAiStore>
    if (parsed.version !== 1 || !Array.isArray(parsed.conversations)) {
      return createEmptyAskAiStore()
    }
    return {
      version: 1,
      activeConversationId:
        typeof parsed.activeConversationId === 'string' ? parsed.activeConversationId : null,
      conversations: parsed.conversations
        .filter((c): c is AskAiConversation => Boolean(c?.id && c.title))
        .map((c) => ({
          id: c.id,
          title: c.title,
          createdAt: c.createdAt ?? new Date().toISOString(),
          updatedAt: c.updatedAt ?? c.createdAt ?? new Date().toISOString(),
          messages: Array.isArray(c.messages) ? c.messages : [],
        })),
    }
  } catch {
    return createEmptyAskAiStore()
  }
}

export function saveAskAiStore(key: string, store: AskAiStore) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(key, JSON.stringify(store))
  } catch {
    /* quota / private mode */
  }
}

export function deriveConversationTitle(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim()
  if (!line) return 'Nouvelle conversation'
  return line.length > 52 ? `${line.slice(0, 49)}…` : line
}
