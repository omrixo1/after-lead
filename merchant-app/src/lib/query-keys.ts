import { getAppVersion } from '@/lib/app-version'

/** Scope every server-state key by user + tenant + app version. */
export type QueryScope = {
  userId: string
  tenantId: string
}

export function scopePrefix(scope: QueryScope) {
  return [scope.tenantId, scope.userId, getAppVersion()] as const
}

/**
 * Canonical TanStack Query keys.
 * Lists/PII domains are memory-only; config domains may be persisted (phase 3).
 */
export const queryKeys = {
  auth: {
    me: (token: string | null) => ['auth', 'me', token] as const,
  },
  /** Config / static — safe to persist (no PII). */
  config: {
    all: (scope: QueryScope) => ['config', ...scopePrefix(scope)] as const,
    settings: (scope: QueryScope, area: string) =>
      ['config', ...scopePrefix(scope), 'settings', area] as const,
    stages: (scope: QueryScope) => ['config', ...scopePrefix(scope), 'stages'] as const,
    carriers: (scope: QueryScope) => ['config', ...scopePrefix(scope), 'carriers'] as const,
    warehouses: (scope: QueryScope) => ['config', ...scopePrefix(scope), 'warehouses'] as const,
    senderAddress: (scope: QueryScope) => ['config', ...scopePrefix(scope), 'sender-address'] as const,
    users: (scope: QueryScope) => ['config', ...scopePrefix(scope), 'users'] as const,
    permissions: (scope: QueryScope) =>
      ['config', ...scopePrefix(scope), 'permissions'] as const,
    catalogList: (scope: QueryScope) =>
      ['config', ...scopePrefix(scope), 'catalogList'] as const,
    channels: (scope: QueryScope) => ['config', ...scopePrefix(scope), 'channels'] as const,
    boutiques: (scope: QueryScope) => ['config', ...scopePrefix(scope), 'boutiques'] as const,
    aiStatus: (scope: QueryScope) => ['config', ...scopePrefix(scope), 'aiStatus'] as const,
  },
  /**
   * Integration connection badges — memory only (never disk).
   * Status must not come from localStorage or another page’s warm catalog cache.
   */
  integrations: {
    all: (scope: QueryScope) => ['integrations', ...scopePrefix(scope)] as const,
    connectionStates: (scope: QueryScope) =>
      ['integrations', ...scopePrefix(scope), 'connectionStates'] as const,
    connections: (scope: QueryScope) =>
      ['integrations', ...scopePrefix(scope), 'connections'] as const,
    catalog: (scope: QueryScope) =>
      ['integrations', ...scopePrefix(scope), 'catalog'] as const,
    /** Shipper delivery only: After Lead variants ↔ products created on Shipper (table + dropdown). */
    shipperLinks: (scope: QueryScope) =>
      ['integrations', ...scopePrefix(scope), 'shipperLinks'] as const,
    shipperLinkTable: (scope: QueryScope, filters: Record<string, unknown>) =>
      ['integrations', ...scopePrefix(scope), 'shipperLinks', 'table', filters] as const,
    shipperLinkOptions: (scope: QueryScope) =>
      ['integrations', ...scopePrefix(scope), 'shipperLinks', 'options'] as const,
  },
  /** Report headline numbers (Analytique overview + tab reports) — memory only. */
  reports: {
    hub: (scope: QueryScope, part: 'analytics' | 'finance') =>
      ['reports', ...scopePrefix(scope), 'hub', part] as const,
    report: (scope: QueryScope, reportId: string, filters: Record<string, unknown>) =>
      ['reports', ...scopePrefix(scope), 'report', reportId, filters] as const,
  },
  /** Lists with PII — memory only, never disk. */
  orders: {
    all: (scope: QueryScope) => ['orders', ...scopePrefix(scope)] as const,
    list: (scope: QueryScope, filters: Record<string, unknown>) =>
      ['orders', ...scopePrefix(scope), 'list', filters] as const,
    leadImports: (scope: QueryScope) => ['orders', ...scopePrefix(scope), 'leadImports'] as const,
    counts: (scope: QueryScope, filters: Record<string, unknown>) =>
      ['orders', ...scopePrefix(scope), 'counts', filters] as const,
    detail: (scope: QueryScope, id: string) =>
      ['orders', ...scopePrefix(scope), 'detail', id] as const,
    timeline: (scope: QueryScope, id: string, filter: string) =>
      ['orders', ...scopePrefix(scope), 'timeline', id, filter] as const,
    /** Deduped Historique tab badge — same counts payload as GET /orders/:id/timeline. */
    timelineCounts: (scope: QueryScope, id: string) =>
      ['orders', ...scopePrefix(scope), 'timelineCounts', id] as const,
    phoneStats: (scope: QueryScope, phone: string) =>
      ['orders', ...scopePrefix(scope), 'phoneStats', phone] as const,
    /** « Scanner les colis » draft batch (per user); under `orders` so order SSE events refresh it. */
    scanDispatch: (scope: QueryScope) => ['orders', ...scopePrefix(scope), 'scanDispatch'] as const,
    ownCouriersBeforeIntigo: (scope: QueryScope) =>
      ['orders', ...scopePrefix(scope), 'ownCouriersBeforeIntigo'] as const,
    scanIndex: (scope: QueryScope) => ['orders', ...scopePrefix(scope), 'scanIndex'] as const,
    scanMissing: (scope: QueryScope) => ['orders', ...scopePrefix(scope), 'scanMissing'] as const,
    scanToPrint: (scope: QueryScope) => ['orders', ...scopePrefix(scope), 'scanToPrint'] as const,
    scanPrinted: (scope: QueryScope) => ['orders', ...scopePrefix(scope), 'scanPrinted'] as const,
    /** « Expédition » · « Aujourd'hui »: today's manifests (one per livreur) with their parcels. */
    shipToday: (scope: QueryScope) => ['orders', ...scopePrefix(scope), 'shipToday'] as const,
    expeditionPage: (scope: QueryScope) => ['orders', ...scopePrefix(scope), 'expeditionPage'] as const,
    /** Sidebar badge for Expédition (late + today's to-dos). */
    shipBadge: (scope: QueryScope) => ['orders', ...scopePrefix(scope), 'shipBadge'] as const,
    /** Sidebar badge for Confirmation (dueNow / later / blocked). */
    confirmBadge: (scope: QueryScope) => ['orders', ...scopePrefix(scope), 'confirmBadge'] as const,
    shipHistory: (scope: QueryScope, q: string, manifestId: string | null) =>
      ['orders', ...scopePrefix(scope), 'shipHistory', q, manifestId] as const,
    /** Orders waiting at the pack station; under `orders` so order SSE events refresh it. */
    packQueue: (scope: QueryScope, warehouseId: string | null) =>
      ['orders', ...scopePrefix(scope), 'packQueue', warehouseId] as const,
    /** « Préparation & vagues » board; under `orders` so order SSE events refresh it. */
    pickBoard: (scope: QueryScope, warehouseId: string | null) =>
      ['orders', ...scopePrefix(scope), 'pickBoard', warehouseId] as const,
    /** « Équipe entrepôt »; under `orders` so order SSE events refresh it. */
    wmsTeam: (
      scope: QueryScope,
      view: 'board' | 'handout' | 'prep' | 'fulfillment' | 'mine',
      filters: Record<string, unknown>,
    ) => ['orders', ...scopePrefix(scope), 'wmsTeam', view, filters] as const,
    wmsTeamWorker: (scope: QueryScope, userId: string, filters: Record<string, unknown>) =>
      ['orders', ...scopePrefix(scope), 'wmsTeam', 'worker', userId, filters] as const,
    /** Dotations + colis prêts: under `wmsTeam` so order events refresh them too. */
    wmsHandouts: (
      scope: QueryScope,
      view?:
        | 'list'
        | 'detail'
        | 'mine'
        | 'templates'
        | 'suggestions'
        | 'stock'
        | 'waiting'
        | 'orders'
        | 'packerStats'
        | 'labelBatches'
        | 'labelProgress'
        | 'labelMissing'
        | 'overdue'
        | 'history'
        | 'workers'
        | 'station',
      params?: Record<string, unknown> | string,
    ) =>
      [
        'orders',
        ...scopePrefix(scope),
        'wmsTeam',
        'handouts',
        ...(view ? [view] : []),
        ...(params !== undefined ? [params] : []),
      ] as const,
  },
  confirmation: {
    all: (scope: QueryScope) => ['confirmation', ...scopePrefix(scope)] as const,
    session: (scope: QueryScope) =>
      ['confirmation', ...scopePrefix(scope), 'session'] as const,
    next: (scope: QueryScope) => ['confirmation', ...scopePrefix(scope), 'next'] as const,
    /** Full call-screen card for a searched order. Live claim data: never persisted. */
    searchCard: (scope: QueryScope, orderId: string) =>
      ['confirmation', ...scopePrefix(scope), 'searchCard', orderId] as const,
    /** Free units + ready bag sizes of variants (« + Ajouter » offer chips). Live stock: never persisted. */
    offerStock: (scope: QueryScope, variantIds: string) =>
      ['confirmation', ...scopePrefix(scope), 'offerStock', variantIds] as const,
    /** The whole active catalogue of « + Ajouter » (« Tous les produits »). Live stock: never persisted. */
    offerCatalog: (scope: QueryScope) => ['confirmation', ...scopePrefix(scope), 'offerCatalog'] as const,
    /** Cross-sell products of « + Ajouter » for the products of an order. Not persisted. */
    offerSuggestions: (scope: QueryScope, productIds: string) =>
      ['confirmation', ...scopePrefix(scope), 'offerSuggestions', productIds] as const,
    /** Address search results (places + the carrier's coverage and fee). Not persisted. */
    geoSearch: (scope: QueryScope, params: Record<string, string>) =>
      ['confirmation', ...scopePrefix(scope), 'geoSearch', params] as const,
    /** Carrier zones + tariff for the address card. Fetched once per session. Not persisted. */
    geoCoverage: (scope: QueryScope, carrierAccountId: string) =>
      ['confirmation', ...scopePrefix(scope), 'geoCoverage', carrierAccountId] as const,
    /** Agent « Mes points » ledger + period KPIs. */
    upsellMe: (scope: QueryScope, params: Record<string, unknown>) =>
      ['confirmation', ...scopePrefix(scope), 'upsellMe', params] as const,
    supervisorBoard: (scope: QueryScope, params: Record<string, unknown>) =>
      ['confirmation', ...scopePrefix(scope), 'supervisorBoard', params] as const,
    supervisorAgent: (scope: QueryScope, userId: string, params: Record<string, unknown>) =>
      ['confirmation', ...scopePrefix(scope), 'supervisorAgent', userId, params] as const,
  },
  dashboard: {
    all: (scope: QueryScope) => ['dashboard', ...scopePrefix(scope)] as const,
    overview: (scope: QueryScope, filters: Record<string, unknown>) =>
      ['dashboard', ...scopePrefix(scope), 'overview', filters] as const,
    attention: (scope: QueryScope, filters: Record<string, unknown>) =>
      ['dashboard', ...scopePrefix(scope), 'attention', filters] as const,
  },
  internalReleases: {
    all: (scope: QueryScope) => ['internal-releases', ...scopePrefix(scope)] as const,
    list: (scope: QueryScope, filters: Record<string, unknown>) =>
      ['internal-releases', ...scopePrefix(scope), 'list', filters] as const,
  },
  stock: {
    unmappedCount: (scope: QueryScope) =>
      ['stock', ...scopePrefix(scope), 'unmappedCount'] as const,
    list: (scope: QueryScope, filters: Record<string, unknown>) =>
      ['stock', ...scopePrefix(scope), 'list', filters] as const,
    variants: (scope: QueryScope, filters: Record<string, unknown>) =>
      ['stock', ...scopePrefix(scope), 'variants', filters] as const,
    stats: (scope: QueryScope, filters: Record<string, unknown>) =>
      ['stock', ...scopePrefix(scope), 'stats', filters] as const,
    skuConflictCount: (scope: QueryScope) =>
      ['stock', ...scopePrefix(scope), 'skuConflictCount'] as const,
  },
  manifests: {
    list: (scope: QueryScope, filters: Record<string, unknown>) =>
      ['manifests', ...scopePrefix(scope), 'list', filters] as const,
  },
  /** Finance « Vue d’ensemble » (totals only, no PII) and its settings. */
  finance: {
    overview: (scope: QueryScope, filters: Record<string, unknown>) =>
      ['finance', ...scopePrefix(scope), 'overview', filters] as const,
    settings: (scope: QueryScope) => ['finance', ...scopePrefix(scope), 'settings'] as const,
    categories: (scope: QueryScope) => ['finance', ...scopePrefix(scope), 'categories'] as const,
  },
  /** Équipe & RH — memory only until VITE_HR_API_LIVE (mock or live). */
  hr: {
    all: (scope: QueryScope) => ['hr', ...scopePrefix(scope)] as const,
    employees: (scope: QueryScope) => ['hr', ...scopePrefix(scope), 'employees'] as const,
    linkableMembers: (scope: QueryScope) =>
      ['hr', ...scopePrefix(scope), 'linkableMembers'] as const,
    leaveBalances: (scope: QueryScope, year?: number) =>
      ['hr', ...scopePrefix(scope), 'leaveBalances', year ?? 'current'] as const,
    leaveRequests: (scope: QueryScope) => ['hr', ...scopePrefix(scope), 'leaveRequests'] as const,
    leaveTypes: (scope: QueryScope) => ['hr', ...scopePrefix(scope), 'leaveTypes'] as const,
    taskPayRules: (scope: QueryScope) => ['hr', ...scopePrefix(scope), 'taskPayRules'] as const,
    taskEarnings: (scope: QueryScope, employeeId?: string) =>
      ['hr', ...scopePrefix(scope), 'taskEarnings', employeeId ?? 'all'] as const,
    settings: (scope: QueryScope) => ['hr', ...scopePrefix(scope), 'settings'] as const,
    payrollRuns: (scope: QueryScope) => ['hr', ...scopePrefix(scope), 'payrollRuns'] as const,
    payrollRun: (scope: QueryScope, runId: string) =>
      ['hr', ...scopePrefix(scope), 'payrollRun', runId] as const,
    advances: (scope: QueryScope) => ['hr', ...scopePrefix(scope), 'advances'] as const,
  },
  pos: {
    register: (scope: QueryScope, deviceKey: string) =>
      ['pos', ...scopePrefix(scope), 'register', deviceKey] as const,
    catalog: (scope: QueryScope, deviceKey: string, filters: Record<string, unknown>) =>
      ['pos', ...scopePrefix(scope), 'catalog', deviceKey, filters] as const,
  },
  me: {
    account: (scope: QueryScope) => ['users', 'me', 'account', ...scopePrefix(scope)] as const,
  },
  calendar: {
    range: (scope: QueryScope, filters: Record<string, unknown>) =>
      ['calendar', ...scopePrefix(scope), 'range', filters] as const,
  },
 
  wms: {
    all: (scope: QueryScope) => ['wms', ...scopePrefix(scope)] as const,
    structure: (scope: QueryScope, warehouseId: string) =>
      ['wms', ...scopePrefix(scope), 'structure', warehouseId] as const,
    structureSettings: (scope: QueryScope) =>
      ['wms', ...scopePrefix(scope), 'structureSettings'] as const,
    locations: (scope: QueryScope, warehouseId: string, filters: Record<string, unknown>) =>
      ['wms', ...scopePrefix(scope), 'locations', warehouseId, filters] as const,
    location: (scope: QueryScope, warehouseId: string, locationId: string) =>
      ['wms', ...scopePrefix(scope), 'location', warehouseId, locationId] as const,
    deactivateCheck: (scope: QueryScope, warehouseId: string, target: Record<string, unknown>) =>
      ['wms', ...scopePrefix(scope), 'deactivateCheck', warehouseId, target] as const,
    organizePreview: (scope: QueryScope, warehouseId: string, input: string) =>
      ['wms', ...scopePrefix(scope), 'organizePreview', warehouseId, input] as const,
    archivePreview: (scope: QueryScope, warehouseId: string) =>
      ['wms', ...scopePrefix(scope), 'archivePreview', warehouseId] as const,
    myWarehouses: (scope: QueryScope) => ['wms', ...scopePrefix(scope), 'myWarehouses'] as const,
    unassignedStaff: (scope: QueryScope) => ['wms', ...scopePrefix(scope), 'unassignedStaff'] as const,
    /** « Compter » sheet of one product in one warehouse. Live stock: never persisted. */
    countSheet: (scope: QueryScope, warehouseId: string, variantId: string) =>
      ['wms', ...scopePrefix(scope), 'countSheet', warehouseId, variantId] as const,
  },
} as const

/**
 * Domains written to IndexedDB so pages paint instantly on the next visit, then revalidate.
 * Never: `integrations` (live connection state), `auth`, `confirmation` (live call claims).
 */
export const PERSISTABLE_QUERY_ROOTS = new Set(['config', 'dashboard', 'stock', 'manifests', 'reports', 'finance'])

/** `orders` is persisted per list view only: details and live pack queues stay in memory. */
const PERSISTABLE_ORDER_VIEWS = new Set([
  'list',
  'counts',
  'pickBoard',
  'expeditionPage',
  'shipBadge',
  'confirmBadge',
])

export function isPersistableQueryKey(queryKey: readonly unknown[]): boolean {
  const root = queryKey[0]
  if (typeof root !== 'string') return false
  if (root === 'orders') return PERSISTABLE_ORDER_VIEWS.has(queryKey[4] as string)
  return PERSISTABLE_QUERY_ROOTS.has(root)
}

/** True when the key was built for exactly this tenant + user (see `scopePrefix`). */
export function isQueryKeyInScope(queryKey: readonly unknown[], scope: QueryScope): boolean {
  return queryKey[1] === scope.tenantId && queryKey[2] === scope.userId
}
