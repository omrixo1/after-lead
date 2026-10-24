import {
  BarChart3,
  MapPin,
  PackageSearch,
  PhoneCall,
  Truck,
  Warehouse,
  Wallet,
  type LucideIcon,
} from 'lucide-react'

import type { MessageKey } from '@/lib/i18n'

export type AskAiSuggestionScope =
  | 'help'
  | 'orders'
  | 'productsStock'
  | 'analytics'
  | 'delivery'
  | 'finance'

export type AskAiSuggestion = {
  id: string
  titleKey: MessageKey
  descKey: MessageKey
  prompt: string
  icon: LucideIcon
  /** Roles that see this first; empty = everyone. */
  roles?: Array<'OWNER' | 'TENANT_ADMIN' | 'AGENT'>
  /** Path prefixes that boost this suggestion. */
  pathHints?: string[]
  /** Scope IA requis pour afficher la suggestion. */
  scope?: AskAiSuggestionScope
}

export const ASK_AI_SUGGESTION_POOL: AskAiSuggestion[] = [
  {
    id: 'daySummary',
    titleKey: 'assistant.suggest.daySummary',
    descKey: 'assistant.suggest.daySummaryDesc',
    prompt: 'Fais-moi un résumé de la journée : KPIs, points d’attention.',
    icon: BarChart3,
    scope: 'analytics',
  },
  {
    id: 'lateConfirm',
    titleKey: 'assistant.suggest.lateConfirm',
    descKey: 'assistant.suggest.lateConfirmDesc',
    prompt: 'Quelles commandes sont en retard de confirmation ?',
    icon: PhoneCall,
    pathHints: ['/app/orders/confirmation'],
    scope: 'orders',
  },
  {
    id: 'orderStatus',
    titleKey: 'assistant.suggest.orderStatus',
    descKey: 'assistant.suggest.orderStatusDesc',
    prompt: 'Où en est la commande — utilise @ pour en citer une.',
    icon: PackageSearch,
    pathHints: ['/app/orders'],
    scope: 'orders',
  },
  {
    id: 'deliveryGov',
    titleKey: 'assistant.suggest.deliveryGov',
    descKey: 'assistant.suggest.deliveryGovDesc',
    prompt: 'Quel est le taux de livraison par gouvernorat ?',
    icon: MapPin,
    pathHints: ['/app/analytics/livraison', '/app/orders'],
    scope: 'analytics',
  },
  {
    id: 'connectCarrier',
    titleKey: 'assistant.suggest.connectCarrier',
    descKey: 'assistant.suggest.connectCarrierDesc',
    prompt: 'Comment connecter un transporteur dans After Lead ?',
    icon: Truck,
    pathHints: ['/app/settings'],
    scope: 'help',
  },
  {
    id: 'lowStock',
    titleKey: 'assistant.suggest.lowStock',
    descKey: 'assistant.suggest.lowStockDesc',
    prompt: 'Quels produits ont un stock bas ?',
    icon: Warehouse,
    pathHints: ['/app/products'],
    scope: 'productsStock',
  },
  {
    id: 'financeSnap',
    titleKey: 'assistant.suggest.financeSnap',
    descKey: 'assistant.suggest.financeSnapDesc',
    prompt: 'Donne-moi un aperçu finance COD (encaissements, dépenses).',
    icon: Wallet,
    roles: ['OWNER', 'TENANT_ADMIN'],
    pathHints: ['/app/finance'],
    scope: 'finance',
  },
]

export const VIZ_TILE_PRESETS = [
  {
    id: 'gov-delivered',
    placeholderKey: 'assistant.viz.preset.gov' as MessageKey,
    prompt: 'Montre un tableau des commandes livrées par gouvernorat ce mois.',
  },
  {
    id: 'confirm-rate',
    placeholderKey: 'assistant.viz.preset.confirm' as MessageKey,
    prompt: 'KPI : taux de confirmation des 7 derniers jours, avec détail par jour.',
  },
  {
    id: 'top-products',
    placeholderKey: 'assistant.viz.preset.products' as MessageKey,
    prompt: 'Top 10 produits vendus ce mois en tableau (quantité et CA).',
  },
] as const

export type AskAiScopesFilter = {
  orders?: 'none' | 'mine' | 'all'
  productsStock?: boolean
  analytics?: 'none' | 'mine' | 'all'
  delivery?: boolean
  finance?: boolean
  help?: boolean
}

function suggestionAllowed(
  s: AskAiSuggestion,
  scopes: AskAiScopesFilter | null | undefined,
): boolean {
  if (!scopes || !s.scope) return true
  switch (s.scope) {
    case 'help':
      return scopes.help !== false
    case 'orders':
      return scopes.orders !== 'none'
    case 'productsStock':
      return scopes.productsStock !== false
    case 'analytics':
      return scopes.analytics !== 'none'
    case 'delivery':
      return scopes.delivery !== false
    case 'finance':
      return scopes.finance === true
    default:
      return true
  }
}

/** Pick `count` suggestions, role/path/scope-aware, excluding ids. */
export function pickSuggestions(args: {
  count?: number
  role?: string | null
  path?: string
  excludeIds?: string[]
  seed?: number
  scopes?: AskAiScopesFilter | null
}): AskAiSuggestion[] {
  const count = args.count ?? 3
  const exclude = new Set(args.excludeIds ?? [])
  const role = (args.role ?? '').toUpperCase()
  const path = args.path ?? ''

  const scored = ASK_AI_SUGGESTION_POOL.filter((s) => {
    if (exclude.has(s.id)) return false
    if (s.roles?.length && role && !s.roles.includes(role as never)) return false
    if (!suggestionAllowed(s, args.scopes)) return false
    return true
  }).map((s, i) => {
    let score = (args.seed ?? 0) * 17 + i * 3
    if (s.pathHints?.some((h) => path.startsWith(h))) score += 100
    return { s, score }
  })

  scored.sort((a, b) => b.score - a.score)
  // Mild shuffle among top candidates
  const top = scored.slice(0, Math.max(count * 2, count))
  for (let i = top.length - 1; i > 0; i--) {
    const j = Math.floor((((args.seed ?? Date.now()) + i * 13) % 97) / 97 * (i + 1))
    ;[top[i], top[j]] = [top[j], top[i]]
  }
  return top.slice(0, count).map((x) => x.s)
}

export type HistoryPeriod = 'today' | 'yesterday' | 'week' | 'older'

export function historyPeriod(iso: string, now = new Date()): HistoryPeriod {
  const d = new Date(iso)
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const startYesterday = new Date(startToday)
  startYesterday.setDate(startYesterday.getDate() - 1)
  const startWeek = new Date(startToday)
  startWeek.setDate(startWeek.getDate() - 7)
  if (d >= startToday) return 'today'
  if (d >= startYesterday) return 'yesterday'
  if (d >= startWeek) return 'week'
  return 'older'
}

export function groupHistoryByPeriod<T extends { updatedAt: string }>(
  rows: T[],
): Record<HistoryPeriod, T[]> {
  const out: Record<HistoryPeriod, T[]> = {
    today: [],
    yesterday: [],
    week: [],
    older: [],
  }
  for (const r of rows) out[historyPeriod(r.updatedAt)].push(r)
  return out
}

export function relativeAge(iso: string, locale: string, now = Date.now()): string {
  const diff = Math.max(0, now - new Date(iso).getTime())
  const mins = Math.floor(diff / 60_000)
  const hours = Math.floor(diff / 3_600_000)
  const days = Math.floor(diff / 86_400_000)
  if (locale === 'fr' || !locale || locale.startsWith('fr')) {
    if (mins < 60) return `il y a ${Math.max(1, mins)} min`
    if (hours < 48) return `il y a ${hours} h`
    return `il y a ${Math.max(1, days)} j`
  }
  const rtf = new Intl.RelativeTimeFormat(locale === 'ar' ? 'ar' : 'en', {
    numeric: 'auto',
  })
  if (mins < 60) return rtf.format(-Math.max(1, mins), 'minute')
  if (hours < 48) return rtf.format(-hours, 'hour')
  return rtf.format(-days, 'day')
}

export function filterHistoryByQuery<T extends { title: string }>(
  rows: T[],
  q: string,
): T[] {
  const needle = q.trim().toLowerCase()
  if (!needle) return rows
  return rows.filter((r) => r.title.toLowerCase().includes(needle))
}
