import type { AiDataScopes } from '../ai-access.types'

export type IntentLang = 'fr' | 'en' | 'ar' | 'darija'
export type AnswerLang = 'fr' | 'en' | 'ar'

export type IntentScopeKey =
  | 'aide'
  | 'commandes'
  | 'clients'
  | 'produits_stock'
  | 'analytique'
  | 'livraison'
  | 'finance'
  | 'salaires'
  | 'reglages'

export type IntentRole = 'OWNER' | 'TENANT_ADMIN' | 'AGENT'

export type IntentRenderType =
  | 'bar_list'
  | 'order_list'
  | 'table'
  | 'agent_table'
  | 'product_list'

export type IntentLink = { label: string; path: string }

export type IntentToolDef = {
  name: string
  params?: Record<string, unknown>
}

export type IntentDef = {
  id: string
  category: string
  type: 'static' | 'data'
  scope: IntentScopeKey
  roles: IntentRole[]
  patterns: Partial<Record<IntentLang, string[]>>
  answer?: Partial<Record<AnswerLang, string>>
  template?: Partial<Record<AnswerLang, string>>
  tool?: IntentToolDef
  links?: IntentLink[]
  followups?: string[]
  render?: IntentRenderType
  requires?: string[]
  ask_if_missing?: Partial<Record<AnswerLang, string>>
  sample_questions?: Partial<Record<IntentLang, string>>
  /** Runtime override */
  enabled?: boolean
}

export type IntentLibrary = {
  version: string
  product: string
  description?: string
  conventions: {
    match_threshold: number
    languages: IntentLang[]
    answer_languages: AnswerLang[]
    roles: IntentRole[]
    scopes: IntentScopeKey[]
    period_default?: string
  }
  intents: IntentDef[]
  fallback: {
    strategy: string
    low_confidence_reply: Record<AnswerLang, string>
    no_permission_reply: Record<AnswerLang, string>
    /** When no LLM provider/API key is configured. */
    no_provider_reply?: Partial<Record<AnswerLang | 'darija', string>>
    off_topic_reply: Record<AnswerLang, string>
  }
}

export type IntentMatchHit = {
  intent: IntentDef
  score: number
  patternLang: IntentLang
  pattern: string
}

export type IntentMatchDenied = IntentMatchHit & { denied: true }

export type IntentMatchOk = IntentMatchHit & { denied?: false }

export type IntentMatchResult =
  | { kind: 'matched'; hit: IntentMatchOk }
  | { kind: 'denied'; hit: IntentMatchDenied }
  | { kind: 'unmatched'; bestScore: number }

export type IntentReplyLink = IntentLink

export type IntentReplyFollowup = { id: string; label: string }

export type IntentReply = {
  intentId: string | null
  score: number
  fastPath: boolean
  text: string
  links: IntentReplyLink[]
  followups: IntentReplyFollowup[]
  renderMarkdown?: string
  entities?: Array<{ type: string; id: string; label: string }>
  reason:
    | 'static'
    | 'data'
    | 'ask_missing'
    | 'no_permission'
    | 'unmatched'
}

export type IntentResolveContext = {
  message: string
  locale: AnswerLang
  role: string | null
  scopes: AiDataScopes
  mentions?: Array<{ type: string; id: string; label: string }>
  /** disabled intent ids from admin overrides */
  disabledIds?: Set<string>
  /** pattern/answer overrides keyed by intent id */
  overrides?: Record<
    string,
    {
      enabled?: boolean
      patterns?: Partial<Record<IntentLang, string[]>>
      answer?: Partial<Record<AnswerLang, string>>
      template?: Partial<Record<AnswerLang, string>>
    }
  >
}
