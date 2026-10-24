import { MembershipRole } from '@prisma/client'

/** Accès Assistant IA : autorisé ou non. */
export type AiAccessFlag = 'allowed' | 'denied'

/** Périmètre commandes pour les tools IA. */
export type AiOrdersScope = 'none' | 'mine' | 'all'

/** Clients : PII masquée ou visible. */
export type AiClientsScope = 'masked' | 'visible'

/** Analytique : stats perso ou toutes. */
export type AiAnalyticsScope = 'none' | 'mine' | 'all'

/**
 * Scopes de données exposables aux tools IA.
 * `help` est toujours true dès que l’accès est autorisé.
 */
export type AiDataScopes = {
  help: boolean
  orders: AiOrdersScope
  clients: AiClientsScope
  productsStock: boolean
  analytics: AiAnalyticsScope
  delivery: boolean
  finance: boolean
  /** Owner only — jamais accordable aux agents. */
  salaries: boolean
  settings: boolean
  /** Phase 2 — off par défaut. */
  actions: boolean
}

export type AiSubjectConfig = {
  access: AiAccessFlag
  scopes: AiDataScopes
}

export type AiTenantAccessConfigJson = {
  roles: Record<'OWNER' | 'TENANT_ADMIN' | 'AGENT', AiSubjectConfig>
  /** Surcharges par équipe (teamId). */
  teams: Record<string, Partial<AiSubjectConfig> & { access?: AiAccessFlag }>
  /** Surcharges par utilisateur (userId). */
  users: Record<string, Partial<AiSubjectConfig> & { access?: AiAccessFlag }>
}

export type AiEffectiveAccess = {
  allowed: boolean
  scopes: AiDataScopes
  /** Source de la résolution (debug / UI). */
  source: 'role' | 'team' | 'user'
}

export const AI_ACCESS_DENIED_MESSAGE =
  "Je n'ai pas accès à ces informations avec vos droits actuels. Demandez à votre administrateur."

export function defaultScopesForRole(role: MembershipRole | string): AiDataScopes {
  const r = String(role).toUpperCase()
  if (r === MembershipRole.OWNER) {
    return {
      help: true,
      orders: 'all',
      clients: 'visible',
      productsStock: true,
      analytics: 'all',
      delivery: true,
      finance: true,
      salaries: true,
      settings: true,
      actions: false,
    }
  }
  if (r === MembershipRole.TENANT_ADMIN) {
    return {
      help: true,
      orders: 'all',
      clients: 'visible',
      productsStock: true,
      analytics: 'all',
      delivery: true,
      finance: true,
      salaries: false,
      settings: true,
      actions: false,
    }
  }
  // AGENT — si accès activé plus tard
  return {
    help: true,
    orders: 'mine',
    clients: 'masked',
    productsStock: true,
    analytics: 'mine',
    delivery: false,
    finance: false,
    salaries: false,
    settings: false,
    actions: false,
  }
}

export function defaultSubjectForRole(role: MembershipRole | string): AiSubjectConfig {
  const r = String(role).toUpperCase()
  const allowed =
    r === MembershipRole.OWNER || r === MembershipRole.TENANT_ADMIN
  return {
    access: allowed ? 'allowed' : 'denied',
    scopes: defaultScopesForRole(role),
  }
}

export function defaultTenantAccessConfig(): AiTenantAccessConfigJson {
  return {
    roles: {
      OWNER: defaultSubjectForRole(MembershipRole.OWNER),
      TENANT_ADMIN: defaultSubjectForRole(MembershipRole.TENANT_ADMIN),
      AGENT: defaultSubjectForRole(MembershipRole.AGENT),
    },
    teams: {},
    users: {},
  }
}

export function normalizeScopes(
  partial: Partial<AiDataScopes> | undefined,
  base: AiDataScopes,
  role: MembershipRole | string | null,
): AiDataScopes {
  const merged: AiDataScopes = { ...base, ...(partial ?? {}) }
  // help always on when access allowed (caller sets help true)
  merged.help = true
  // salaries: Owner only
  if (String(role ?? '').toUpperCase() !== MembershipRole.OWNER) {
    merged.salaries = false
  }
  // actions phase 2 — force off unless explicitly true later
  if (partial?.actions == null) merged.actions = false
  return merged
}

/** Scopes métier → labels UI courts. */
export function scopeSummaryLabels(scopes: AiDataScopes, locale: 'fr' | 'en' = 'fr'): string[] {
  const fr = locale === 'fr'
  const out: string[] = []
  if (scopes.help) out.push(fr ? 'Aide' : 'Help')
  if (scopes.orders === 'mine') out.push(fr ? 'Mes commandes' : 'My orders')
  else if (scopes.orders === 'all') out.push(fr ? 'Commandes' : 'Orders')
  if (scopes.clients === 'masked') out.push(fr ? 'Clients masqués' : 'Masked clients')
  else if (scopes.clients === 'visible') out.push(fr ? 'Clients' : 'Clients')
  if (scopes.productsStock) out.push(fr ? 'Produits' : 'Products')
  if (scopes.analytics === 'mine') out.push(fr ? 'Mes stats' : 'My stats')
  else if (scopes.analytics === 'all') out.push(fr ? 'Analytique' : 'Analytics')
  if (scopes.delivery) out.push(fr ? 'Livraison' : 'Delivery')
  if (scopes.finance) out.push(fr ? 'Finance' : 'Finance')
  if (scopes.salaries) out.push(fr ? 'Salaires' : 'Salaries')
  if (scopes.settings) out.push(fr ? 'Réglages' : 'Settings')
  return out
}

/** Tools → scope requis. */
export type AiToolScopeNeed =
  | { kind: 'help' }
  | { kind: 'orders' }
  | { kind: 'productsStock' }
  | { kind: 'analytics' }
  | { kind: 'delivery' }
  | { kind: 'finance' }
  | { kind: 'salaries' }
  | { kind: 'settings' }
  | { kind: 'actions' }

export const AI_TOOL_SCOPE_NEEDS: Record<string, AiToolScopeNeed> = {
  searchHelpDocs: { kind: 'help' },
  searchOrders: { kind: 'orders' },
  getOrder: { kind: 'orders' },
  getStock: { kind: 'productsStock' },
  getProduct: { kind: 'productsStock' },
  getMetrics: { kind: 'analytics' },
  getAgentStats: { kind: 'analytics' },
  getCarrierStatus: { kind: 'delivery' },
  getFinanceSnapshot: { kind: 'finance' },
}

export function toolAllowedByScopes(
  toolName: string,
  scopes: AiDataScopes,
): boolean {
  const need = AI_TOOL_SCOPE_NEEDS[toolName]
  if (!need) return false
  switch (need.kind) {
    case 'help':
      return scopes.help
    case 'orders':
      return scopes.orders !== 'none'
    case 'productsStock':
      return scopes.productsStock
    case 'analytics':
      return scopes.analytics !== 'none'
    case 'delivery':
      return scopes.delivery
    case 'finance':
      return scopes.finance
    case 'salaries':
      return scopes.salaries
    case 'settings':
      return scopes.settings
    case 'actions':
      return scopes.actions
    default:
      return false
  }
}
