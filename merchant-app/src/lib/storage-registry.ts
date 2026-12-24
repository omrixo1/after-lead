// i18n-ignore-file — storage key registry / schemas, never rendered UI copy.
import { z } from 'zod'

export type StorageScope = 'device' | 'user' | 'userWorkspace'
export type StorageBackend = 'local' | 'session'

export type StorageEntry<T> = {
  name: string
  version: number
  backend: StorageBackend
  scope: StorageScope
  schema: { parse(v: unknown): T; safeParse(v: unknown): { success: boolean; data?: T } }
  ttlMs?: number
  /** Cached copy of /users/me/preferences.clientPrefs */
  serverPref?: boolean
  defaultValue?: T
  /** Legacy / scheduled IDB migration — still registered for purge */
  deprecated?: boolean
}

const kpiPeriodSchema = z.enum(['today', '7d', '30d', 'month'])
const labelFormatSchema = z.enum(['50x30', '50x25', '100x50', 'A4'])

const partialAppearanceSchema = z
  .object({
    theme: z.enum(['light', 'dark', 'system']).optional(),
    accentColor: z.string().nullable().optional(),
    fontFamily: z.enum(['inter', 'system']).optional(),
    arabicFont: z.enum(['noto', 'ibm']).optional(),
    textSize: z.enum(['small', 'normal', 'large', 'xlarge']).optional(),
    fontWeight: z.enum(['normal', 'strong']).optional(),
    density: z.enum(['compact', 'comfortable', 'spacious']).optional(),
    sidebarWidth: z.enum(['narrow', 'normal', 'wide']).optional(),
    sidebarCollapsedDefault: z.boolean().optional(),
    radius: z.enum(['square', 'rounded', 'large']).optional(),
    motion: z.enum(['normal', 'reduced']).optional(),
    locale: z.enum(['fr', 'en', 'ar']).optional(),
    numerals: z.enum(['latin', 'arab']).optional(),
  })
  .strict()

const appearanceSchema = z.object({
  workspace: partialAppearanceSchema,
  user: partialAppearanceSchema,
})

const themeLegacySchema = z.enum(['light', 'dark'])

const uiPreferencesSchema = z.object({
  fontScale: z.enum(['small', 'normal', 'large', 'xlarge']),
  cardDensity: z.enum(['compact', 'comfortable', 'spacious']),
  sidebarSize: z.enum(['small', 'normal', 'wide']),
  contentWidth: z.enum(['compact', 'wide', 'full']),
})

const navGroupIdSchema = z.string()
const navGroupsSchema = z.record(navGroupIdSchema, z.boolean())

const sidebarModuleKeySchema = z.enum(['analytics', 'finance', 'orders', 'products', 'procurement', 'pos'])
const sidebarModulesSchema = z.record(sidebarModuleKeySchema, z.boolean())

const roleRefSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
})

const settingsNavShapeSchema = z.object({
  userId: z.string(),
  tenantId: z.string(),
  rows: z.number(),
  companyName: z.string(),
  domain: z.string(),
  logo: z.string().nullable(),
})

/** Slim cached user — no email / phone (token-storage migration). */
const authUserSchema = z
  .object({
    id: z.string(),
    fullName: z.string().optional(),
    tenantId: z.string().optional(),
    tenantName: z.string().optional(),
    tenantLogo: z.string().nullable().optional(),
    tenantSlug: z.string().optional(),
    membershipRole: z
      .enum(['OWNER', 'TENANT_ADMIN', 'AGENT', 'COURIER', 'PREPARATEUR'])
      .optional(),
    roles: z.array(roleRefSchema).optional(),
    isSuperAdmin: z.boolean().optional(),
    platformRole: z.enum(['SUPER_ADMIN', 'PLATFORM_ADMIN']).nullable().optional(),
  })
  .strict()

const tabPrefsSchema = z.object({
  pinned: z.array(z.string()),
  order: z.array(z.string()),
})

const ordersListFiltersSchema = z.object({
  scope: z.string(),
  filters: z.record(z.string(), z.unknown()),
})

const prepareResumeSchema = z.object({
  ids: z.array(z.string()),
  warehouseChoice: z.string(),
  carrierId: z.string(),
  printLabels: z.boolean(),
  printPicking: z.boolean(),
  returnPath: z.string(),
})

const preparePrintSchema = z.object({
  printLabels: z.boolean(),
  printPicking: z.boolean(),
})

const expeditionSessionSchema = z.object({
  scanned: z.number(),
  dup: z.number(),
  err: z.number(),
  recent: z.array(
    z.object({
      tone: z.enum(['ok', 'warn', 'err']),
      ref: z.string(),
      carrier: z.string(),
      at: z.number(),
      id: z.string(),
      /** @deprecated legacy field — still accepted when reading old session payloads */
      label: z.string().optional(),
    }),
  ),
})

const workspaceSwitchBroadcastSchema = z.object({
  type: z.literal('workspace-switch'),
  tenantId: z.string(),
  name: z.string(),
  sessionId: z.string().optional(),
  at: z.number(),
})

const workspaceSwitchingSchema = z.object({
  tenantId: z.string(),
  name: z.string(),
  logo: z.string().nullable(),
  startedAt: z.number(),
})

const activitySavedViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  filters: z.record(z.string(), z.unknown()),
})

const pendingOutcomeSchema = z.object({
  id: z.string(),
  clientMutationId: z.string(),
  orderId: z.string(),
  body: z.record(z.string(), z.unknown()),
  savedAt: z.string(),
  orderRef: z.string().optional(),
  status: z.enum(['pending', 'failed']).optional(),
  lastError: z.string().optional(),
  retryCount: z.number().optional(),
})

const wmsOfflineScanSchema = z.object({
  id: z.string(),
  path: z.string(),
  body: z.unknown(),
  createdAt: z.number(),
})

const posCartLineSchema = z
  .object({
    key: z.string(),
    title: z.string(),
    quantity: z.number(),
    unitPrice: z.number(),
    variantId: z.string().nullable().optional(),
    variantTitle: z.string().nullable().optional(),
    sku: z.string().nullable().optional(),
    imageUrl: z.string().nullable().optional(),
    custom: z.boolean().optional(),
    requiresShipping: z.boolean().optional(),
  })
  .passthrough()

const posCartSchema = z.object({
  lines: z.array(posCartLineSchema),
  customerName: z.string(),
  customerPhone: z.string(),
  discountKind: z.enum(['amount', 'percent']).nullable(),
  discountValue: z.number().nullable(),
})

const flagSchema = z.union([z.literal('0'), z.literal('1')])
const tourDoneSchema = z.literal('1')

function entry<T>(def: StorageEntry<T>): StorageEntry<T> {
  return def
}

export const STORAGE_REGISTRY = {
  settingsNavShape: entry({
    name: 'settingsNavShape',
    version: 1,
    backend: 'local',
    scope: 'device',
    schema: settingsNavShapeSchema,
  }),
  authUser: entry({
    name: 'authUser',
    version: 1,
    backend: 'local',
    scope: 'device',
    schema: authUserSchema,
  }),
  appearance: entry({
    name: 'appearance',
    version: 1,
    backend: 'local',
    scope: 'device',
    schema: appearanceSchema,
    serverPref: true,
    defaultValue: { workspace: {}, user: {} },
  }),
  themeLegacy: entry({
    name: 'themeLegacy',
    version: 1,
    backend: 'local',
    scope: 'device',
    schema: themeLegacySchema,
  }),
  uiPreferences: entry({
    name: 'uiPreferences',
    version: 1,
    backend: 'local',
    scope: 'device',
    schema: uiPreferencesSchema,
    serverPref: true,
  }),
  navGroups: entry({
    name: 'navGroups',
    version: 1,
    backend: 'local',
    scope: 'device',
    schema: navGroupsSchema,
    serverPref: true,
    defaultValue: {},
  }),
  sidebarModules: entry({
    name: 'sidebarModules',
    version: 1,
    backend: 'local',
    scope: 'device',
    schema: sidebarModulesSchema,
    serverPref: true,
  }),
  preferredTimezone: entry({
    name: 'preferredTimezone',
    version: 1,
    backend: 'session',
    scope: 'device',
    schema: z.string(),
  }),
  sidebarCollapsed: entry({
    name: 'sidebarCollapsed',
    version: 1,
    backend: 'local',
    scope: 'user',
    schema: flagSchema,
    defaultValue: '0',
  }),
  kpiPeriod: entry({
    name: 'kpiPeriod',
    version: 1,
    backend: 'local',
    scope: 'user',
    schema: kpiPeriodSchema,
    defaultValue: 'today',
  }),
  askAiOpen: entry({
    name: 'askAiOpen',
    version: 1,
    backend: 'session',
    scope: 'device',
    schema: flagSchema,
    defaultValue: '0',
  }),
  askAiReturnPath: entry({
    name: 'askAiReturnPath',
    version: 1,
    backend: 'session',
    scope: 'device',
    schema: z.string(),
    defaultValue: '/app',
  }),
  chunkReload: entry({
    name: 'chunkReload',
    version: 1,
    backend: 'session',
    scope: 'device',
    schema: z.literal('1'),
    /** Session-only guard — expire stale flags after 24 h. */
    ttlMs: 86_400_000,
  }),
  confirmationTabId: entry({
    name: 'confirmationTabId',
    version: 1,
    backend: 'session',
    scope: 'device',
    schema: z.string(),
  }),
  wmsDesignerTour: entry({
    name: 'wmsDesignerTour',
    version: 1,
    backend: 'local',
    scope: 'user',
    schema: tourDoneSchema,
  }),
  wmsLabelFormat: entry({
    name: 'wmsLabelFormat',
    version: 1,
    backend: 'local',
    scope: 'user',
    schema: labelFormatSchema,
    defaultValue: '50x30',
  }),
  wmsLastWarehouse: entry({
    name: 'wmsLastWarehouse',
    version: 1,
    backend: 'local',
    scope: 'user',
    schema: z.string(),
  }),
  ordersPageSize: entry({
    name: 'ordersPageSize',
    version: 1,
    backend: 'local',
    scope: 'device',
    schema: z.number(),
    defaultValue: 25,
  }),
  ordersVisibleCols: entry({
    name: 'ordersVisibleCols',
    version: 4,
    backend: 'local',
    scope: 'device',
    schema: z.array(z.string()),
  }),
  ordersCollapsedLotKeys: entry({
    name: 'ordersCollapsedLotKeys',
    version: 1,
    backend: 'local',
    scope: 'device',
    schema: z.array(z.string()),
    defaultValue: [],
  }),
  ordersLotCollapseSeen: entry({
    name: 'ordersLotCollapseSeen',
    version: 1,
    backend: 'local',
    scope: 'device',
    schema: z.array(z.string()),
    defaultValue: [],
  }),
  ordersTabs: entry({
    name: 'ordersTabs',
    version: 1,
    backend: 'local',
    scope: 'userWorkspace',
    schema: tabPrefsSchema,
    defaultValue: { pinned: [], order: [] },
  }),
  ordersLastListFilters: entry({
    name: 'ordersLastListFilters',
    version: 1,
    backend: 'session',
    scope: 'device',
    schema: ordersListFiltersSchema,
  }),
  prepareResume: entry({
    name: 'prepareResume',
    version: 1,
    backend: 'session',
    scope: 'device',
    schema: prepareResumeSchema,
  }),
  preparePrint: entry({
    name: 'preparePrint',
    version: 1,
    backend: 'local',
    scope: 'user',
    schema: preparePrintSchema,
    defaultValue: { printLabels: true, printPicking: true },
  }),
  confirmationSound: entry({
    name: 'confirmationSound',
    version: 1,
    backend: 'local',
    scope: 'device',
    schema: flagSchema,
    defaultValue: '1',
  }),
  expeditionScanSession: entry({
    name: 'expeditionScanSession',
    version: 1,
    backend: 'session',
    scope: 'userWorkspace',
    schema: expeditionSessionSchema,
  }),
  activitySavedViews: entry({
    name: 'activitySavedViews',
    version: 1,
    backend: 'local',
    scope: 'device',
    schema: z.array(activitySavedViewSchema),
    defaultValue: [],
  }),
  appsNotify: entry({
    name: 'appsNotify',
    version: 1,
    backend: 'local',
    scope: 'device',
    schema: z.record(z.string(), z.boolean()),
    defaultValue: {},
  }),
  posDevice: entry({
    name: 'posDevice',
    version: 1,
    backend: 'local',
    scope: 'device',
    schema: z.string(),
  }),
  posFavorites: entry({
    name: 'posFavorites',
    version: 1,
    backend: 'local',
    scope: 'device',
    schema: z.array(z.string()),
    defaultValue: [],
  }),
  cacheActiveScope: entry({
    name: 'cacheActiveScope',
    version: 1,
    backend: 'local',
    scope: 'device',
    schema: z.string(),
  }),
  cacheAppVersion: entry({
    name: 'cacheAppVersion',
    version: 1,
    backend: 'local',
    scope: 'device',
    schema: z.string(),
  }),
  workspaceSwitch: entry({
    name: 'workspaceSwitch',
    version: 1,
    backend: 'local',
    scope: 'device',
    schema: workspaceSwitchBroadcastSchema,
  }),
  workspaceSwitchToast: entry({
    name: 'workspaceSwitchToast',
    version: 1,
    backend: 'session',
    scope: 'device',
    schema: z.string(),
  }),
  workspaceSwitchSelf: entry({
    name: 'workspaceSwitchSelf',
    version: 1,
    backend: 'session',
    scope: 'device',
    schema: z.literal('1'),
  }),
  workspaceSwitching: entry({
    name: 'workspaceSwitching',
    version: 1,
    backend: 'session',
    scope: 'device',
    schema: workspaceSwitchingSchema,
  }),
  confirmationOutcomePending: entry({
    name: 'confirmationOutcomePending',
    version: 1,
    backend: 'local',
    scope: 'device',
    schema: z.array(pendingOutcomeSchema),
    deprecated: true,
    defaultValue: [],
  }),
  wmsOfflineScanQueue: entry({
    name: 'wmsOfflineScanQueue',
    version: 1,
    backend: 'local',
    scope: 'device',
    schema: z.array(wmsOfflineScanSchema),
    deprecated: true,
    defaultValue: [],
  }),
  posCart: entry({
    name: 'posCart',
    version: 2,
    backend: 'session',
    scope: 'userWorkspace',
    schema: posCartSchema,
    deprecated: true,
  }),
  /**
   * Banner dismiss = snooze until next calendar day (Africa/Tunis) or until the
   * item fingerprint changes (new alert). Never permanent — critical included.
   */
  bannerSnooze: entry({
    name: 'bannerSnooze',
    version: 1,
    backend: 'local',
    scope: 'user',
    schema: z.record(
      z.string(),
      z.object({
        untilDay: z.string(),
        fingerprint: z.string(),
      }),
    ),
    defaultValue: {},
  }),
  /**
   * Sender-address banner dismiss: hide for 24h per user. Never permanent while
   * the warehouse address is still missing.
   */
  senderAddressBannerDismissedAt: entry({
    name: 'senderAddressBannerDismissedAt',
    version: 1,
    backend: 'local',
    scope: 'user',
    schema: z.number(),
    ttlMs: 24 * 60 * 60 * 1000,
  }),
} as const satisfies Record<string, StorageEntry<unknown>>

export type StorageRegistryName = keyof typeof STORAGE_REGISTRY

export type LegacyKeyMigration = {
  /** Exact legacy key or regex matching the full storage key */
  pattern: string | RegExp
  entryName: StorageRegistryName
  /** Drop without migrating (e.g. superseded column prefs v3) */
  drop?: boolean
  /**
   * Extract optional suffix for the new physical key (orders visible cols stage, expedition day, …).
   * Only used when migrating into a versioned registry entry.
   */
  suffixFromKey?: (legacyKey: string) => string | undefined
  /**
   * Parse legacy raw string into data for schema validation (before envelope write).
   * Return undefined to skip migration.
   */
  parseRaw?: (raw: string) => unknown
}

function legacyExact(key: string, entryName: StorageRegistryName, opts?: Omit<LegacyKeyMigration, 'pattern' | 'entryName'>) {
  return { pattern: key, entryName, ...opts }
}

/** Old physical keys → registry entry (purge + one-shot migration). */
export const LEGACY_KEY_MIGRATIONS: LegacyKeyMigration[] = [
  legacyExact('erp_auth_user', 'authUser', {
    parseRaw: (raw) => {
      try {
        const u = JSON.parse(raw) as Record<string, unknown>
        if (!u || typeof u.id !== 'string') return undefined
        return {
          id: u.id,
          fullName: typeof u.fullName === 'string' ? u.fullName : undefined,
          tenantId: typeof u.tenantId === 'string' ? u.tenantId : undefined,
          tenantName: typeof u.tenantName === 'string' ? u.tenantName : undefined,
          tenantLogo: u.tenantLogo === null || typeof u.tenantLogo === 'string' ? u.tenantLogo : undefined,
          tenantSlug: typeof u.tenantSlug === 'string' ? u.tenantSlug : undefined,
          membershipRole: u.membershipRole,
          roles: u.roles,
          isSuperAdmin: typeof u.isSuperAdmin === 'boolean' ? u.isSuperAdmin : undefined,
          platformRole: u.platformRole ?? undefined,
        }
      } catch {
        return undefined
      }
    },
  }),
  legacyExact('erp_appearance_v1', 'appearance'),
  legacyExact('erp_theme_v1', 'themeLegacy', {
    parseRaw: (raw) => (raw === 'light' || raw === 'dark' ? raw : undefined),
  }),
  legacyExact('erp_ui_preferences_v1', 'uiPreferences'),
  legacyExact('erp-nav-groups-v1', 'navGroups'),
  legacyExact('erp-nav-orders-open', 'navGroups', {
    parseRaw: (raw) => ({ orders: raw !== '0' }),
    drop: true,
  }),
  legacyExact('erp-nav-products-open', 'navGroups', {
    parseRaw: (raw) => ({ products: raw !== '0' }),
    drop: true,
  }),
  legacyExact('erp_sidebar_modules_v1', 'sidebarModules'),
  legacyExact('erp_preferred_timezone_v1', 'preferredTimezone', { parseRaw: (raw) => raw }),
  legacyExact('erp-sidebar-collapsed', 'sidebarCollapsed', { parseRaw: (raw) => (raw === '1' ? '1' : '0') }),
  {
    pattern: /^erp-sidebar-collapsed:(?<userId>[^:]+)$/,
    entryName: 'sidebarCollapsed',
    parseRaw: (raw) => (raw === '1' ? '1' : '0'),
  },
  {
    pattern: /^kpiPeriod:(?<userId>[^:]+)$/,
    entryName: 'kpiPeriod',
    parseRaw: (raw) => (raw === 'today' || raw === '7d' || raw === '30d' || raw === 'month' ? raw : undefined),
  },
  legacyExact('afterlead.askAi.open', 'askAiOpen', { parseRaw: (raw) => (raw === '1' ? '1' : '0') }),
  legacyExact('afterlead.askAi.returnPath', 'askAiReturnPath', { parseRaw: (raw) => raw }),
  legacyExact('erp:chunk-reload-v1', 'chunkReload', { parseRaw: (raw) => (raw === '1' ? '1' : undefined) }),
  legacyExact('al_confirmation_tab_id', 'confirmationTabId', { parseRaw: (raw) => raw }),
  legacyExact('wms-designer-tour-v1', 'wmsDesignerTour', {
    parseRaw: (raw) => (raw === '1' ? '1' : undefined),
  }),
  legacyExact('erp_wms_label_format', 'wmsLabelFormat', { parseRaw: (raw) => raw }),
  legacyExact('erp_wms_last_warehouse_id', 'wmsLastWarehouse', { parseRaw: (raw) => raw }),
  {
    pattern: /^erp_wms_last_warehouse_id:(?<userId>[^:]+)$/,
    entryName: 'wmsLastWarehouse',
    parseRaw: (raw) => raw,
  },
  legacyExact('orders.pageSize', 'ordersPageSize'),
  {
    pattern: /^orders\.visibleCols\.v4\.(?<stage>.+)$/,
    entryName: 'ordersVisibleCols',
    suffixFromKey: (k) => k.replace(/^orders\.visibleCols\.v4\./, ''),
  },
  { pattern: /^orders\.visibleCols\.v3\./, entryName: 'ordersVisibleCols', drop: true },
  { pattern: /^orders\.visibleCols\.v2\./, entryName: 'ordersVisibleCols', drop: true },
  legacyExact('orders.collapsedLotKeys', 'ordersCollapsedLotKeys'),
  legacyExact('orders.lotCollapseSeen', 'ordersLotCollapseSeen'),
  {
    pattern: /^orders\.tabs:(?<tenant>[^:]+):(?<userId>[^:]+)$/,
    entryName: 'ordersTabs',
  },
  legacyExact('erp_orders_last_list_filters_v1', 'ordersLastListFilters'),
  legacyExact('erp_prepare_resume_v1', 'prepareResume'),
  {
    pattern: /^erp_prepare_print_v1:(?<userId>[^:]+)$/,
    entryName: 'preparePrint',
  },
  legacyExact('erp_confirmation_sound', 'confirmationSound', {
    parseRaw: (raw) => (raw === '0' ? '0' : '1'),
  }),
  {
    pattern: /^exp-scan-session:(?<tenant>[^:]+):(?<userId>[^:]+):(?<day>\d{4}-\d{2}-\d{2})$/,
    entryName: 'expeditionScanSession',
    suffixFromKey: (k) => k.split(':').slice(-1)[0],
  },
  legacyExact('activity.savedViews.v1', 'activitySavedViews'),
  legacyExact('apps.notify', 'appsNotify'),
  legacyExact('erp_pos_device_v1', 'posDevice', { parseRaw: (raw) => raw }),
  legacyExact('erp_pos_favorites_v1', 'posFavorites'),
  legacyExact('erp_cache_active_scope', 'cacheActiveScope', { parseRaw: (raw) => raw }),
  legacyExact('erp_cache_app_version', 'cacheAppVersion', { parseRaw: (raw) => raw }),
  legacyExact('erp_workspace_switch', 'workspaceSwitch'),
  legacyExact('erp_workspace_switch_toast', 'workspaceSwitchToast', { parseRaw: (raw) => raw }),
  legacyExact('erp_workspace_switch_self', 'workspaceSwitchSelf', {
    parseRaw: (raw) => (raw === '1' ? '1' : undefined),
  }),
  legacyExact('erp_workspace_switching_v1', 'workspaceSwitching'),
  legacyExact('al-confirmation-outcome-pending', 'confirmationOutcomePending'),
  legacyExact('erp.wms.offlineScanQueue', 'wmsOfflineScanQueue'),
  legacyExact('erp_pos_cart_v1', 'posCart', { drop: true }),
  {
    pattern: /^erp_pos_cart_v2:(?<tenant>[^:]+):(?<userId>[^:]+)$/,
    entryName: 'posCart',
  },
]

export function getRegistryEntry(name: string): StorageEntry<unknown> | undefined {
  return STORAGE_REGISTRY[name as StorageRegistryName]
}

export function registryPhysicalPrefix(entry: StorageEntry<unknown>): string {
  return `erp.${entry.name}.v${entry.version}`
}