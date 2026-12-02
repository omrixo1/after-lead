import { apiFetch } from '@/lib/api'
import { getApiFetchBase } from '@/lib/api-base'
import { getAppLocale, translate } from '@/lib/i18n'

export type AiEntity = {
  type: 'order' | 'product' | 'customer' | 'carrier' | 'agent' | 'help'
  id: string
  label: string
}

export type AiIntentLink = { label: string; path: string }
export type AiIntentFollowup = { id: string; label: string }

export type AiMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  entities: AiEntity[] | null
  feedback: number | null
  createdAt: string
  /** Fast-path intent extras (ephemeral on stream; not always persisted). */
  links?: AiIntentLink[] | null
  followups?: AiIntentFollowup[] | null
  intentId?: string | null
  fastPath?: boolean
}

export type AiConversationSummary = {
  id: string
  title: string
  createdAt: string
  updatedAt: string
}

export type AiConversation = AiConversationSummary & {
  messages: AiMessage[]
}

export type AiMentionItem = {
  type: AiEntity['type']
  id: string
  label: string
  subtitle?: string
}

export type AiQuota = {
  plan: string
  messagesUsed: number
  messagesLimit: number
  tokensUsed: number
  tokensLimit: number
  remainingMessages: number
  remainingTokens: number
  dailyTokensUsed: number
  dailyTokensLimit: number
  dailyPercent: number
  remainingDailyTokens: number
  exceeded: boolean
  exceededReason?: 'daily' | 'monthly' | null
  alertLevel?: 'ok' | 'warn' | 'exceeded'
  resetAt?: string
  dailySource?: string
}

export type AiTeamUsage = {
  dayKey: string
  resetAt: string
  users: Array<{
    userId: string
    email: string
    fullName: string | null
    role: string
    dailyTokensUsed: number
    dailyTokensLimit: number
    dailyPercent: number
    dailySource: string
    alertLevel: 'ok' | 'warn' | 'exceeded'
  }>
}

export type AiStreamEvent =
  | { type: 'meta'; conversationId: string }
  | { type: 'delta'; text: string }
  | {
      type: 'done'
      messageId: string
      content: string
      entities: AiEntity[]
      quota: AiQuota
      intentId?: string | null
      fastPath?: boolean
      links?: AiIntentLink[]
      followups?: AiIntentFollowup[]
    }
  | { type: 'error'; message: string; code?: string; requestId?: string }

export type AiDataScopes = {
  help: boolean
  orders: 'none' | 'mine' | 'all'
  clients: 'masked' | 'visible'
  productsStock: boolean
  analytics: 'none' | 'mine' | 'all'
  delivery: boolean
  finance: boolean
  salaries: boolean
  settings: boolean
  actions: boolean
}

export type AiPublicStatus = {
  enabled: boolean
  features: { assistant: boolean; builder: boolean; insights: boolean }
  /** Platform on + feature + accès tenant/user. */
  accessAllowed?: boolean
  scopes?: AiDataScopes | null
  scopeLabels?: string[]
  comingSoonMessage: string
}

export type AiAccessSubject = {
  access: 'allowed' | 'denied'
  scopes: AiDataScopes
}

export type AiAccessConfig = {
  roles: {
    OWNER: AiAccessSubject
    TENANT_ADMIN: AiAccessSubject
    AGENT: AiAccessSubject
  }
  teams: Record<string, Partial<AiAccessSubject> & { access?: 'allowed' | 'denied' }>
  users: Record<string, Partial<AiAccessSubject> & { access?: 'allowed' | 'denied' }>
}

export type AiAccessMemberRow = {
  userId: string
  role: string
  label: string
  email?: string | null
  phone?: string | null
  teams: Array<{ id: string; name: string }>
  /** Explicit user override, or null = selon le rôle. */
  override: 'allowed' | 'denied' | null
  /** Resolved: role → team → user. */
  effective: 'allowed' | 'denied'
}

export type AiAccessConfigResponse = {
  config: AiAccessConfig
  teams: Array<{ id: string; name: string }>
  members: AiAccessMemberRow[]
}

export async function getAiStatus(token: string) {
  return apiFetch<AiPublicStatus>('/ai/status', { token })
}

export async function getAiAccessConfig(token: string) {
  return apiFetch<AiAccessConfigResponse>('/ai/access-config', { token })
}

export async function updateAiAccessConfig(token: string, config: AiAccessConfig) {
  return apiFetch<{ config: AiAccessConfig }>('/ai/access-config', {
    token,
    method: 'PATCH',
    body: JSON.stringify({ config }),
  })
}

export async function getAiQuota(token: string) {
  return apiFetch<AiQuota>('/ai/quota', { token })
}

export async function getAiTeamUsage(token: string) {
  return apiFetch<AiTeamUsage>('/ai/team-usage', { token })
}

export async function listAiConversations(token: string) {
  return apiFetch<AiConversationSummary[]>('/ai/conversations', { token })
}

export async function createAiConversation(token: string) {
  return apiFetch<AiConversation>('/ai/conversations', {
    token,
    method: 'POST',
  })
}

export async function getAiConversation(token: string, id: string) {
  return apiFetch<AiConversation>(`/ai/conversations/${id}`, { token })
}

export async function renameAiConversation(
  token: string,
  id: string,
  title: string,
) {
  return apiFetch<{ id: string; title: string }>(`/ai/conversations/${id}`, {
    token,
    method: 'PATCH',
    body: JSON.stringify({ title }),
  })
}

export async function deleteAiConversation(token: string, id: string) {
  return apiFetch<{ ok: boolean }>(`/ai/conversations/${id}`, {
    token,
    method: 'DELETE',
  })
}

export async function searchAiMentions(token: string, q: string) {
  const qs = new URLSearchParams({ q })
  return apiFetch<{ items: AiMentionItem[] }>(`/ai/mentions?${qs}`, { token })
}

export async function setAiFeedback(
  token: string,
  messageId: string,
  feedback: 1 | -1 | null,
) {
  return apiFetch<{ id: string; feedback: number | null }>(
    `/ai/messages/${messageId}/feedback`,
    {
      token,
      method: 'PATCH',
      body: JSON.stringify({ feedback }),
    },
  )
}

export async function streamAiChat(args: {
  token: string
  message: string
  conversationId?: string | null
  locale: string
  pagePath?: string
  mentions?: AiEntity[]
  signal?: AbortSignal
  onEvent: (ev: AiStreamEvent) => void
}) {
  const url = `${getApiFetchBase()}/ai/chat`
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${args.token}`,
  }

  const res = await fetch(url, {
    method: 'POST',
    headers,
    signal: args.signal,
    body: JSON.stringify({
      message: args.message,
      conversationId: args.conversationId || undefined,
      locale: args.locale,
      pagePath: args.pagePath,
      mentions: args.mentions,
    }),
  })

  if (!res.ok || !res.body) {
    let message = translate(getAppLocale(), 'assistant.replyFailed')
    let code: string | undefined
    let requestId: string | undefined =
      res.headers.get('x-request-id') ?? undefined
    try {
      const j = (await res.json()) as {
        message?: string
        code?: string
        requestId?: string
      }
      if (j.message && !/\/Users\/|ENOENT|node_modules/.test(j.message)) {
        message = j.message
      }
      code = j.code
      requestId = j.requestId || requestId
    } catch {
      /* ignore */
    }
    if (!navigator.onLine) {
      args.onEvent({
        type: 'error',
        code: 'NETWORK_ERROR',
        message: translate(getAppLocale(), 'errors.offline'),
        requestId,
      })
      return
    }
    args.onEvent({ type: 'error', message, code, requestId })
    return
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const parts = buffer.split('\n\n')
    buffer = parts.pop() ?? ''
    for (const part of parts) {
      const line = part
        .split('\n')
        .find((l) => l.startsWith('data: '))
      if (!line) continue
      try {
        const ev = JSON.parse(line.slice(6)) as AiStreamEvent
        args.onEvent(ev)
      } catch {
        /* ignore bad chunk */
      }
    }
  }
}
