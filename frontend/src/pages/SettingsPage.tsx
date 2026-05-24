import {
  Bell,
  Briefcase,
  Check,
  Clock,
  CodeXml,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Globe,
  KeyRound,
  Laptop,
  Loader2,
  Mail,
  Moon,
  Package,
  Palette,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Store,
  Trash2,
  Truck,
  UserRound,
} from 'lucide-react'
import {
  startTransition,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'

import { INTEGRATIONS_SHOPIFY_PATH } from '@/lib/integrations-platforms'

import { useAuth } from '@/auth/auth-context'
import { ShopifyLogo } from '@/components/icons/ShopifyLogo'
import { CompanySettingsBlock } from '@/components/settings/CompanySettingsBlock'
import { UiPreferenceField } from '@/components/settings/ui-preference-field'
import { FulfillmentCostSettingsBlock } from '@/components/settings/FulfillmentCostSettingsBlock'
import { HrRemunerationSettingsBlock } from '@/components/settings/HrRemunerationSettingsBlock'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import {
  Skeleton,
  SkeletonCard,
  SkeletonListRow,
  SkeletonText,
} from '@/components/ui/Skeleton'
import { ApiError } from '@/lib/api'
import {
  createDeveloperApiCredential,
  deleteDeveloperApiCredential,
  getDeveloperApiCredentials,
  getFulfillmentChangeImpact,
  getFulfillmentAppSettings,
  listFulfillmentAppSettingsAll,
  patchFulfillmentAppSettings,
  type DeveloperApiCredential,
  type FulfillmentChangeImpact,
  type FulfillmentMode,
  type FulfillmentAppSettingsPerStore,
} from '@/lib/app-settings-api'
import { sessionCacheGet, sessionCacheSet } from '@/lib/session-data-cache'
import {
  getShopifyStoresSessionCache,
  invalidateShopifyStoresSessionCache,
  setShopifyStoresSessionCache,
} from '@/lib/shopify-stores-session-cache'
import { getThemeMode, setThemeMode, subscribeTheme, type ThemeMode } from '@/lib/theme'
import {
  deleteShopifyStore,
  listShopifyStores,
  startShopifyOAuth,
  tryNormalizeShopifyDomainDraft,
  type ShopifyStore,
} from '@/lib/shopify-api'
import {
  getPreferences,
  getSessions,
  patchEmail,
  patchProfile,
  patchPassword,
  patchPreferences,
  revokeOtherSessions,
  revokeSession,
  type SessionRow,
  type UserPreferences,
} from '@/lib/me-api'
import { listAdmins } from '@/lib/users-api'
import { academyCard, academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import { deliveryCompanyDisplayName, deliveryCompanyOptions } from '@/lib/fulfillment-partner-labels'
import { emitFulfillmentChanged } from '@/lib/fulfillment-events'
import { listInventoryChannelIntegrations, type ChannelIntegrationSummary } from '@/lib/inventory-api'
import { persistUiPreferences } from '@/lib/ui-preferences'
import { applyLocaleAndTimezoneFromPrefs, notifyLocalePrefsChanged } from '@/lib/locale-preferences'
import { cn } from '@/lib/utils'

/** Libellé français pour `ChannelIntegration.lastSyncAt` (Boutique). */
function formatShopifyLastSyncLabelFr(lastSyncAt: string | null | undefined): string {
  if (!lastSyncAt) return 'Jamais synchronisé'
  const t = new Date(lastSyncAt).getTime()
  if (Number.isNaN(t)) return 'Jamais synchronisé'
  const sec = Math.max(0, Math.floor((Date.now() - t) / 1000))
  if (sec < 60) {
    return `Dernière sync: il y a ${sec} seconde${sec === 1 ? '' : 's'}`
  }
  const min = Math.floor(sec / 60)
  if (min < 60) {
    return `Dernière sync: il y a ${min} minute${min === 1 ? '' : 's'}`
  }
  const h = Math.floor(min / 60)
  if (h < 24) {
    return `Dernière sync: il y a ${h} heure${h === 1 ? '' : 's'}`
  }
  const d = Math.floor(h / 24)
  return `Dernière sync: il y a ${d} jour${d === 1 ? '' : 's'}`
}

function ToggleSwitch({
  checked,
  onCheckedChange,
  disabled,
  labelledBy,
}: {
  checked: boolean
  onCheckedChange: (next: boolean) => void
  disabled?: boolean
  labelledBy?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'relative inline-flex h-7 w-14 shrink-0 cursor-pointer items-center rounded-full border transition-all duration-200 focus-visible:ring-2 focus-visible:ring-[var(--brand-orange)]/40 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
        checked
          ? 'border-[var(--brand-orange)] bg-[var(--brand-orange)]'
          : 'border-[#D1D5DB] bg-[#D1D5DB] dark:border-[#4B5563] dark:bg-[#4B5563]',
      )}
    >
      <span
        className={cn(
          'pointer-events-none absolute top-1/2 size-6 -translate-y-1/2 rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.25)] transition-transform duration-200',
          checked ? 'translate-x-7' : 'translate-x-0.5',
        )}
      />
    </button>
  )
}

function formatSessionWhenCompact(iso: string) {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

/** UA complet conservé pour title/tooltip ; affichage compact pour la liste. */
function summarizeUserAgent(ua: string | null): string {
  if (!ua?.trim()) return 'Appareil inconnu'
  const u = ua

  let browser = 'Navigateur'
  if (/Edg\//.test(u)) browser = 'Edge'
  else if (/OPR\/|Opera\//.test(u)) browser = 'Opera'
  else if (/Firefox\//.test(u)) browser = 'Firefox'
  else if (/Chrome\/|Chromium\//.test(u)) browser = 'Chrome'
  else if (/Version\/.* Safari\//.test(u) && !/Chrome\//.test(u)) browser = 'Safari'
  else if (/Safari\//.test(u) && !/Chrome\//.test(u)) browser = 'Safari'

  let os = ''
  if (/Windows NT/.test(u)) os = 'Windows'
  else if (/Mac OS X|Macintosh/.test(u)) os = 'macOS'
  else if (/Android/.test(u)) os = 'Android'
  else if (/iPhone|iPad|iPod/.test(u)) os = 'iOS'
  else if (/Linux/.test(u)) os = 'Linux'

  return os ? `${browser} · ${os}` : browser
}

function formatSessionIp(ip: string | null | undefined): string {
  if (!ip?.trim()) return 'local'
  const t = ip.trim()
  if (t === '::1' || t === '127.0.0.1' || t === '::ffff:127.0.0.1') return 'local'
  return t
}

const SETTINGS_PREFS_CACHE_NS = 'settings-prefs'
const SETTINGS_SESSIONS_CACHE_NS = 'settings-sessions'
const SETTINGS_INTERNAL_DELIVERY_TEAM_CACHE_NS = 'settings-internal-delivery-team'

/** Commerce platforms with store-connection UI (extend when adding providers). */
type CommercePlatformId = 'shopify'

type SettingsSection =
  | 'profile'
  | 'security'
  | 'developer'
  | 'sessions'
  | 'notifications'
  | 'company'
  | 'fulfillment'
  | 'hr_remuneration'
  | 'integrations'
  | 'appearance'

const SETTINGS_SECTION_SLUG_BY_ID: Record<SettingsSection, string> = {
  profile: 'profil',
  security: 'mot-de-passe',
  company: 'societe',
  integrations: 'boutique',
  fulfillment: 'fulfillment',
  hr_remuneration: 'hr-remuneration',
  sessions: 'sessions',
  notifications: 'notifications',
  appearance: 'apparence-langue',
  developer: 'developpeurs',
}

const SETTINGS_SECTION_ID_BY_SLUG: Record<string, SettingsSection> = Object.fromEntries(
  Object.entries(SETTINGS_SECTION_SLUG_BY_ID).map(([id, slug]) => [slug, id as SettingsSection]),
)

type FulfillmentModeId =
  | 'FULFILLMENT_CENTER'
  | 'LIVRAISON_EXTERNE'
  | 'LIVRAISON_INTERNE'
  | 'ERP_FULL_SERVICE'

const FULFILLMENT_SELECTION_LIMIT = 2

function buildFulfillmentDeactivateBlockMessage(
  label: string,
  orders: number,
  pack: number,
): string {
  const packHint =
    pack > 0 ? ` Dont ${pack} flux pick-pack encore actif(s).` : ''
  return (
    `Impossible de désactiver « ${label} » : ${orders} commande(s) en cours utilisent encore ce mode.${packHint} ` +
    'Finalisez ou annulez ces commandes avant de désactiver la configuration.'
  )
}

const fulfillmentModeDisplayLabels: Record<FulfillmentModeId, string> = {
  FULFILLMENT_CENTER: 'Fulfillment',
  LIVRAISON_EXTERNE: 'Externe',
  LIVRAISON_INTERNE: 'Interne',
  ERP_FULL_SERVICE: 'Complet',
}

const fulfillmentModeCards: Array<{
  id: FulfillmentModeId
  title: string
  description: string
  flow: string
  icon: ReactNode
  disabled?: boolean
}> = [
  {
    id: 'FULFILLMENT_CENTER',
    title: fulfillmentModeDisplayLabels.FULFILLMENT_CENTER,
    description: 'Entrepot externe. Suivi stock ERP desactive pour les commandes associees.',
    flow: 'received -> sent_to_fc -> fc_confirmed -> shipped -> delivered',
    icon: <Package className="size-4 text-[#1F2937]" aria-hidden />,
  },
  {
    id: 'LIVRAISON_EXTERNE',
    title: fulfillmentModeDisplayLabels.LIVRAISON_EXTERNE,
    description: 'Stock gere en interne, livraison via transporteur tiers.',
    flow: 'received -> confirmed -> picking -> packed -> handed_to_carrier -> shipped -> delivered',
    icon: <ShoppingBag className="size-4 text-[#1F2937]" aria-hidden />,
  },
  {
    id: 'LIVRAISON_INTERNE',
    title: fulfillmentModeDisplayLabels.LIVRAISON_INTERNE,
    description: 'Stock + livraison operes par vos equipes internes.',
    flow: 'received -> confirmed -> picking -> packed -> assigned_to_driver -> out_for_delivery -> delivered',
    icon: <UserRound className="size-4 text-[#1F2937]" aria-hidden />,
  },
  {
    id: 'ERP_FULL_SERVICE',
    title: fulfillmentModeDisplayLabels.ERP_FULL_SERVICE,
    description: 'Nous gerons tout: stockage, preparation, expedition et suivi de livraison.',
    flow: 'received -> prioritized -> prepared -> shipped -> delivered',
    icon: <ShieldCheck className="size-4 text-[#1F2937]" aria-hidden />,
    disabled: true,
  },
]

const fulfillmentCenterOptions = [
  { id: 'fc_tunis', name: 'Shipper' },
  { id: 'dhl_france', name: 'First Delivery' },
  { id: 'aramex_casa', name: 'Aramex' },
]

const fcConfirmationHandlingOptions = [
  { id: 'INTERNAL_TEAM', name: 'Confirmation par equipe interne' },
  { id: 'FULFILLMENT_CENTER', name: 'Confirmation geree par le fulfillment center' },
] as const

const API_DOCS_URL = '/api/docs'
const DEVELOPER_KEYS_LIMIT = 5

type SettingsPageProps = {
  singleSection?: SettingsSection
}

export function SettingsPage(props: SettingsPageProps = {}) {
  const { singleSection } = props
  const { user, token, refreshUser } = useAuth()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  /** Ne pas coupler le bootstrap données à tout changement de query (ex. `section`) — évite lag / re-fetch inutiles. */
  const shopifyOAuthConnected = searchParams.get('connected') === 'true'
  const shopifyOAuthErrorEncoded = searchParams.get('oauth_error')
  const shopifyOAuthShopDomain = searchParams.get('shopDomain')
  const emailId = useId()
  const themeMode = useSyncExternalStore(subscribeTheme, getThemeMode, (): ThemeMode => 'light')

  const [emailDraft, setEmailDraft] = useState('')
  const [fullNameDraft, setFullNameDraft] = useState('')
  const [emailPwd, setEmailPwd] = useState('')
  const [emailSaving, setEmailSaving] = useState(false)
  const [emailFeedback, setEmailFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  )

  useEffect(() => {
    setEmailDraft(user?.email ?? '')
    setFullNameDraft(user?.fullName ?? '')
  }, [user?.email, user?.fullName])

  const [shopDomainDraft, setShopDomainDraft] = useState('')
  const [shopifyStores, setShopifyStores] = useState<ShopifyStore[]>([])
  const [shopifyLoading, setShopifyLoading] = useState(true)
  const [shopifyBusy, setShopifyBusy] = useState(false)
  const [shopifyFeedback, setShopifyFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  )
  const [integrationsPlatform, setIntegrationsPlatform] = useState<CommercePlatformId>('shopify')
  const [developerCredentials, setDeveloperCredentials] = useState<DeveloperApiCredential[]>([])
  const [pendingDeveloperDeleteId, setPendingDeveloperDeleteId] = useState<string | null>(null)
  const [copiedDeveloperField, setCopiedDeveloperField] = useState<string | null>(null)
  const [visibleDeveloperSecrets, setVisibleDeveloperSecrets] = useState<Set<string>>(new Set())
  const [developerLoading, setDeveloperLoading] = useState(false)
  const [developerError, setDeveloperError] = useState<string | null>(null)
  const [developerGenerating, setDeveloperGenerating] = useState(false)
  const [developerDeletingId, setDeveloperDeletingId] = useState<string | null>(null)
  const [deleteStoreTarget, setDeleteStoreTarget] = useState<ShopifyStore | null>(null)
  const [deleteStoreConfirmText, setDeleteStoreConfirmText] = useState('')
  const [deleteStoreBusy, setDeleteStoreBusy] = useState(false)
  const [deleteStoreError, setDeleteStoreError] = useState<string | null>(null)

  const [prefs, setPrefs] = useState<UserPreferences | null>(null)
  const [prefsLoading, setPrefsLoading] = useState(true)
  const [prefsError, setPrefsError] = useState<string | null>(null)
  const preferencesWriteGenerationRef = useRef(0)

  const [sessions, setSessions] = useState<SessionRow[]>([])
  const [sessionsLoading, setSessionsLoading] = useState(true)
  const [sessionsError, setSessionsError] = useState<string | null>(null)
  const [sessionBusyId, setSessionBusyId] = useState<string | null>(null)
  const [revokingOthers, setRevokingOthers] = useState(false)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [pwdSubmitting, setPwdSubmitting] = useState(false)
  const [pwdFeedback, setPwdFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [activeSection, setActiveSection] = useState<SettingsSection>(() => {
    if (singleSection) return singleSection
    const slug = searchParams.get('section')
    return (slug && SETTINGS_SECTION_ID_BY_SLUG[slug]) || 'profile'
  })
  const [selectedFulfillmentModes, setSelectedFulfillmentModes] = useState<Set<FulfillmentModeId>>(
    new Set(),
  )
  const [activeConfigMode, setActiveConfigMode] = useState<FulfillmentModeId>('FULFILLMENT_CENTER')
  const [selectedFulfillmentCenterId, setSelectedFulfillmentCenterId] = useState<string>(
    fulfillmentCenterOptions[0]?.id ?? '',
  )
  const [selectedFcConfirmationMode, setSelectedFcConfirmationMode] = useState<
    'INTERNAL_TEAM' | 'FULFILLMENT_CENTER' | ''
  >('INTERNAL_TEAM')
  const [pendingFulfillmentCenterId, setPendingFulfillmentCenterId] = useState<string | null>(null)
  const [pendingDeliveryCompanyId, setPendingDeliveryCompanyId] = useState<string | null>(null)
  const [pendingFulfillmentImpact, setPendingFulfillmentImpact] = useState<{
    nextModes: FulfillmentModeId[]
    impact: FulfillmentChangeImpact
    headlineModeLabel: string
    focusModeId?: FulfillmentModeId
  } | null>(null)
  const [fulfillmentFcBannerCount, setFulfillmentFcBannerCount] = useState<number | null>(null)
  const [pendingFcConfirmationMode, setPendingFcConfirmationMode] = useState<
    'INTERNAL_TEAM' | 'FULFILLMENT_CENTER' | null
  >(null)
  const [selectedDeliveryCompanyId, setSelectedDeliveryCompanyId] = useState<string>('')
  const [fulfillmentSelectionError, setFulfillmentSelectionError] = useState<string | null>(null)
  const [internalDeliveryTeamAssigned, setInternalDeliveryTeamAssigned] = useState<boolean | null>(
    null,
  )
  const [internalDeliveryTeamLoading, setInternalDeliveryTeamLoading] = useState(false)
  const [channelIntegrations, setChannelIntegrations] = useState<ChannelIntegrationSummary[]>([])
  const [selectedFulfillmentChannelIntegrationId, setSelectedFulfillmentChannelIntegrationId] =
    useState<string>('')
  const [fulfillmentSettingsByStore, setFulfillmentSettingsByStore] = useState<
    FulfillmentAppSettingsPerStore[]
  >([])
  /** Chargement des réglages fulfillment pour la boutique sélectionnée (évite flash + annule les requêtes obsolètes). */
  const [fulfillmentStoreConfigLoading, setFulfillmentStoreConfigLoading] = useState(false)
  /** Impact API + PATCH + bannière FC lors d’un changement de modes actifs. */
  const [fulfillmentModesBusy, setFulfillmentModesBusy] = useState(false)
  const fulfillmentStoreLoadGenRef = useRef(0)

  const saveFulfillmentSettings = useCallback(
    async (
      modes: FulfillmentModeId[],
      centerId: string,
      fcConfirmationMode: 'INTERNAL_TEAM' | 'FULFILLMENT_CENTER' | '',
      deliveryCompanyId: string,
      options?: { silent?: boolean; throwOnError?: boolean },
    ) => {
      if (!token) return
      try {
        await patchFulfillmentAppSettings(token, {
          fulfillmentActiveModes: modes as FulfillmentMode[],
          fulfillmentCenterPartner: centerId,
          fulfillmentCenterConfirmationMode: fcConfirmationMode || undefined,
          deliveryCompanyPartner: deliveryCompanyId,
        }, {
          channelIntegrationId: selectedFulfillmentChannelIntegrationId || undefined,
        })
        emitFulfillmentChanged()
        if (!options?.silent) {
          setFulfillmentSelectionError(null)
        }
      } catch (e) {
        if (options?.throwOnError) throw e
        if (!options?.silent) {
          setFulfillmentSelectionError(
            e instanceof ApiError ? e.message : 'Enregistrement fulfillment impossible.',
          )
        }
      }
    },
    [selectedFulfillmentChannelIntegrationId, token],
  )

  const refreshFulfillmentFcBanner = useCallback(async () => {
    if (!token) {
      setFulfillmentFcBannerCount(null)
      return
    }
    const cid = selectedFulfillmentChannelIntegrationId.trim()
    if (!cid) {
      setFulfillmentFcBannerCount(null)
      return
    }
    try {
      const impact = await getFulfillmentChangeImpact(token, { channelIntegrationId: cid })
      setFulfillmentFcBannerCount(
        impact.fulfillmentCenterInProgress > 0 ? impact.fulfillmentCenterInProgress : null,
      )
    } catch {
      setFulfillmentFcBannerCount(null)
    }
  }, [token, selectedFulfillmentChannelIntegrationId])

  const persistModesFromSet = useCallback(
    async (next: Set<FulfillmentModeId>) => {
      if (!token) return
      setFulfillmentSelectionError(null)
      try {
        await saveFulfillmentSettings(
          Array.from(next),
          selectedFulfillmentCenterId,
          selectedFcConfirmationMode,
          selectedDeliveryCompanyId,
          { silent: true, throwOnError: true },
        )
      } catch (e) {
        setFulfillmentSelectionError(
          e instanceof ApiError ? e.message : 'Enregistrement fulfillment impossible.',
        )
        return
      }
      setSelectedFulfillmentModes(next)
      await refreshFulfillmentFcBanner()
      void (async () => {
        try {
          const rows = await listFulfillmentAppSettingsAll(token)
          setFulfillmentSettingsByStore(rows)
        } catch {
          // best-effort : synthèse par boutique
        }
      })()
    },
    [
      token,
      saveFulfillmentSettings,
      selectedFulfillmentCenterId,
      selectedFcConfirmationMode,
      selectedDeliveryCompanyId,
      refreshFulfillmentFcBanner,
      listFulfillmentAppSettingsAll,
    ],
  )

  const runImpactGateThenPersist = useCallback(
    async (next: Set<FulfillmentModeId>, headlineModeLabel: string, focusModeId?: FulfillmentModeId) => {
      if (!token) return
      const cid = selectedFulfillmentChannelIntegrationId.trim()
      const removed = [...selectedFulfillmentModes].filter(
        (m) => !next.has(m) && m !== 'ERP_FULL_SERVICE',
      )

      if (cid && removed.length > 0) {
        for (const mode of removed) {
          try {
            const impact = await getFulfillmentChangeImpact(token, {
              channelIntegrationId: cid,
              mode: mode as FulfillmentMode,
            })
            if (impact.hasImpact) {
              setFulfillmentSelectionError(
                buildFulfillmentDeactivateBlockMessage(
                  fulfillmentModeDisplayLabels[mode],
                  impact.inProgressOrders,
                  impact.pendingPackOrders,
                ),
              )
              return
            }
          } catch (e) {
            setFulfillmentSelectionError(
              e instanceof ApiError ? e.message : 'Vérification des commandes en cours impossible.',
            )
            return
          }
        }
        setFulfillmentSelectionError(null)
        await persistModesFromSet(next)
        startTransition(() => {
          setActiveConfigMode((prev) => {
            if (focusModeId && next.has(focusModeId)) return focusModeId
            return next.has(prev) ? prev : (Array.from(next)[0] ?? 'FULFILLMENT_CENTER')
          })
        })
        return
      }

      let impact: FulfillmentChangeImpact | null = null
      if (cid) {
        try {
          impact = await getFulfillmentChangeImpact(token, { channelIntegrationId: cid })
        } catch {
          impact = null
        }
      }
      if (impact?.hasImpact) {
        setPendingFulfillmentImpact({
          nextModes: Array.from(next),
          impact,
          headlineModeLabel,
          focusModeId,
        })
        return
      }
      setFulfillmentSelectionError(null)
      await persistModesFromSet(next)
      startTransition(() => {
        setActiveConfigMode((prev) => {
          if (focusModeId && next.has(focusModeId)) return focusModeId
          return next.has(prev) ? prev : (Array.from(next)[0] ?? 'FULFILLMENT_CENTER')
        })
      })
    },
    [token, selectedFulfillmentChannelIntegrationId, persistModesFromSet, selectedFulfillmentModes],
  )

  const loadInternalDeliveryTeamStatus = useCallback(
    async (force = false) => {
      if (!token || !user?.isSuperAdmin) return
      if (!force) {
        const cached = sessionCacheGet<boolean>(
          SETTINGS_INTERNAL_DELIVERY_TEAM_CACHE_NS,
          'assigned',
          2 * 60 * 1000,
        )
        if (cached !== null) {
          setInternalDeliveryTeamAssigned(cached)
          return
        }
      }
      setInternalDeliveryTeamLoading(true)
      try {
        const admins = await listAdmins(token)
        const hasDeliveryTeam = admins.some((admin) =>
          (admin.roles ?? []).some((role) =>
            /livreur|delivery|driver|coursier/i.test(`${role.slug} ${role.name}`),
          ),
        )
        setInternalDeliveryTeamAssigned(hasDeliveryTeam)
        sessionCacheSet(SETTINGS_INTERNAL_DELIVERY_TEAM_CACHE_NS, 'assigned', hasDeliveryTeam)
      } catch {
        setInternalDeliveryTeamAssigned(null)
      } finally {
        setInternalDeliveryTeamLoading(false)
      }
    },
    [token, user?.isSuperAdmin],
  )

  const loadChannelIntegrations = useCallback(async () => {
    if (!token) return
    try {
      const integrations = await listInventoryChannelIntegrations(
        token,
        user?.tenantId?.trim() || undefined,
      )
      setChannelIntegrations(integrations)
      setSelectedFulfillmentChannelIntegrationId((prev) => {
        if (prev && integrations.some((i) => i.id === prev)) return prev
        return integrations[0]?.id ?? ''
      })
    } catch {
      setChannelIntegrations([])
      setSelectedFulfillmentChannelIntegrationId('')
    }
  }, [token, user?.tenantId])

  useEffect(() => {
    void loadChannelIntegrations()
  }, [loadChannelIntegrations])

  useEffect(() => {
    if (activeSection !== 'integrations' || !token) return
    void loadChannelIntegrations()
    const id = window.setInterval(() => {
      void loadChannelIntegrations()
    }, 60_000)
    return () => window.clearInterval(id)
  }, [activeSection, token, loadChannelIntegrations])

  useEffect(() => {
    if (singleSection === 'integrations' || !token) return
    void (async () => {
      try {
        const rows = await listFulfillmentAppSettingsAll(token)
        setFulfillmentSettingsByStore(rows)
      } catch {
        setFulfillmentSettingsByStore([])
      }
    })()
  }, [token, singleSection])

  useEffect(() => {
    if (singleSection === 'integrations') {
      setFulfillmentStoreConfigLoading(false)
      return
    }
    if (!token) {
      setFulfillmentStoreConfigLoading(false)
      return
    }
    const loadId = ++fulfillmentStoreLoadGenRef.current
    const ac = new AbortController()
    setFulfillmentStoreConfigLoading(true)
    setFulfillmentSelectionError(null)
    void (async () => {
      try {
        const cfg = await getFulfillmentAppSettings(token, {
          channelIntegrationId: selectedFulfillmentChannelIntegrationId || undefined,
          signal: ac.signal,
        })
        if (loadId !== fulfillmentStoreLoadGenRef.current) return
        const nextModes = cfg.fulfillmentActiveModes.slice(
          0,
          FULFILLMENT_SELECTION_LIMIT,
        ) as FulfillmentModeId[]
        setSelectedFulfillmentModes(new Set(nextModes))
        setActiveConfigMode(nextModes[0] ?? 'FULFILLMENT_CENTER')
        setSelectedFulfillmentCenterId(cfg.fulfillmentCenterPartner ?? fulfillmentCenterOptions[0]?.id ?? '')
        setSelectedFcConfirmationMode(cfg.fulfillmentCenterConfirmationMode ?? 'INTERNAL_TEAM')
        setSelectedDeliveryCompanyId(cfg.deliveryCompanyPartner ?? '')
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return
        if (loadId !== fulfillmentStoreLoadGenRef.current) return
        setFulfillmentSelectionError(
          e instanceof ApiError ? e.message : 'Chargement fulfillment impossible.',
        )
      } finally {
        if (loadId === fulfillmentStoreLoadGenRef.current) {
          setFulfillmentStoreConfigLoading(false)
        }
      }
    })()
    return () => {
      ac.abort()
    }
  }, [selectedFulfillmentChannelIntegrationId, token, singleSection])

  useEffect(() => {
    if (
      activeSection !== 'fulfillment' ||
      activeConfigMode !== 'LIVRAISON_INTERNE' ||
      !selectedFulfillmentModes.has('LIVRAISON_INTERNE')
    ) {
      return
    }
    void loadInternalDeliveryTeamStatus()
  }, [
    activeConfigMode,
    activeSection,
    loadInternalDeliveryTeamStatus,
    selectedFulfillmentModes,
  ])

  useEffect(() => {
    if (activeSection !== 'fulfillment' || !token) return
    void refreshFulfillmentFcBanner()
  }, [activeSection, token, refreshFulfillmentFcBanner])

  const activateFulfillmentMode = useCallback(
    async (mode: FulfillmentModeId) => {
      if (mode === 'ERP_FULL_SERVICE') return
      if (mode === 'FULFILLMENT_CENTER' && !selectedFulfillmentCenterId) {
        setFulfillmentSelectionError(
          'Choisissez d’abord un fulfillment center partenaire pour activer FULFILLMENT_CENTER.',
        )
        return
      }
      if (mode === 'FULFILLMENT_CENTER' && !selectedFcConfirmationMode) {
        setFulfillmentSelectionError(
          'Choisissez qui confirme les commandes pour activer FULFILLMENT_CENTER.',
        )
        return
      }
      if (mode === 'LIVRAISON_EXTERNE' && !selectedDeliveryCompanyId) {
        setFulfillmentSelectionError(
          'Choisissez d’abord une societe de livraison pour activer LIVRAISON_EXTERNE.',
        )
        return
      }
      const next = new Set(selectedFulfillmentModes)
      if (next.has(mode)) return
      if (next.size >= FULFILLMENT_SELECTION_LIMIT) {
        setFulfillmentSelectionError(
          'Limite atteinte : désactivez un mode actif avant d’en activer un autre.',
        )
        return
      }
      next.add(mode)
      setFulfillmentModesBusy(true)
      try {
        await runImpactGateThenPersist(next, fulfillmentModeDisplayLabels[mode], mode)
      } finally {
        setFulfillmentModesBusy(false)
      }
    },
    [
      runImpactGateThenPersist,
      selectedDeliveryCompanyId,
      selectedFcConfirmationMode,
      selectedFulfillmentCenterId,
      selectedFulfillmentModes,
    ],
  )

  const fulfillmentInactivePreviewLocked = useMemo(() => {
    if (selectedFulfillmentModes.size < FULFILLMENT_SELECTION_LIMIT) return false
    if (activeConfigMode === 'ERP_FULL_SERVICE') return false
    return !selectedFulfillmentModes.has(activeConfigMode)
  }, [activeConfigMode, selectedFulfillmentModes])

  const deactivateFulfillmentMode = useCallback(
    async (mode: FulfillmentModeId) => {
      const next = new Set(selectedFulfillmentModes)
      if (!next.has(mode)) return
      if (next.size <= 1) {
        setFulfillmentSelectionError('Au moins un modele logistique doit rester actif.')
        return
      }
      setFulfillmentSelectionError(null)
      next.delete(mode)
      setFulfillmentModesBusy(true)
      try {
        await runImpactGateThenPersist(next, fulfillmentModeDisplayLabels[mode])
      } finally {
        setFulfillmentModesBusy(false)
      }
    },
    [runImpactGateThenPersist, selectedFulfillmentModes],
  )

  const loadPrefs = useCallback(
    async (force = false) => {
      if (!token) return
      if (!force) {
        const hit = sessionCacheGet<UserPreferences>(SETTINGS_PREFS_CACHE_NS, 'me')
        if (hit) {
          setPrefs(hit)
          setPrefsLoading(false)
          setPrefsError(null)
          return
        }
      }
      setPrefsLoading(true)
      setPrefsError(null)
      try {
        const data = await getPreferences(token)
        setPrefs(data)
        sessionCacheSet(SETTINGS_PREFS_CACHE_NS, 'me', data)
      } catch (e) {
        setPrefsError(e instanceof ApiError ? e.message : 'Chargement impossible')
      } finally {
        setPrefsLoading(false)
      }
    },
    [token],
  )

  const loadSessions = useCallback(
    async (force = false) => {
      if (!token) return
      if (!force) {
        const hit = sessionCacheGet<SessionRow[]>(SETTINGS_SESSIONS_CACHE_NS, 'me')
        if (hit) {
          setSessions(hit)
          setSessionsLoading(false)
          setSessionsError(null)
          return
        }
      }
      setSessionsLoading(true)
      setSessionsError(null)
      try {
        const data = await getSessions(token)
        setSessions(data)
        sessionCacheSet(SETTINGS_SESSIONS_CACHE_NS, 'me', data)
      } catch (e) {
        setSessionsError(e instanceof ApiError ? e.message : 'Chargement impossible')
      } finally {
        setSessionsLoading(false)
      }
    },
    [token],
  )

  const loadShopifyStores = useCallback(
    async (force = false) => {
      if (!token) return
      if (force) {
        invalidateShopifyStoresSessionCache()
      }
      if (!force) {
        const hit = getShopifyStoresSessionCache()
        // `[]` est truthy : sans cette garde, une liste vide cachée empêchait tout re-fetch après OAuth.
        if (hit && hit.length > 0) {
          setShopifyStores(hit)
          setShopifyLoading(false)
          return
        }
      }
      setShopifyLoading(true)
      try {
        const rows = await listShopifyStores(token)
        setShopifyStoresSessionCache(rows)
        setShopifyStores(rows)
      } catch (e) {
        setShopifyFeedback({
          type: 'err',
          text: e instanceof ApiError ? e.message : 'Chargement des boutiques Shopify impossible.',
        })
      } finally {
        setShopifyLoading(false)
      }
    },
    [token],
  )

  useEffect(() => {
    if (!token) return
    void loadPrefs(false)
    void loadSessions(false)
    if (shopifyOAuthConnected) {
      return
    }
    void loadShopifyStores(false)
  }, [token, loadPrefs, loadSessions, loadShopifyStores, shopifyOAuthConnected])

  useEffect(() => {
    if (activeSection !== 'sessions' || !token) return
    void loadSessions(true)
  }, [activeSection, token, loadSessions])

  useEffect(() => {
    if (!prefs) return
    persistUiPreferences({
      fontScale: prefs.fontScale,
      cardDensity: prefs.cardDensity,
      sidebarSize: prefs.sidebarSize,
      contentWidth: prefs.contentWidth,
    })
    applyLocaleAndTimezoneFromPrefs(prefs)
  }, [prefs])

  useEffect(() => {
    if (singleSection) return
    if (searchParams.get('section') === 'boutique') {
      const next = new URLSearchParams(searchParams)
      next.delete('section')
      const qs = next.toString()
      navigate(`${INTEGRATIONS_SHOPIFY_PATH}${qs ? `?${qs}` : ''}`, { replace: true })
    }
  }, [singleSection, searchParams, navigate])

  useEffect(() => {
    if (singleSection) return
    if (searchParams.get('connected') === 'true' || searchParams.get('oauth_error')) {
      return
    }
    const sectionSlug = searchParams.get('section')
    const sectionFromQuery = sectionSlug ? SETTINGS_SECTION_ID_BY_SLUG[sectionSlug] : null

    if (sectionFromQuery) {
      setActiveSection((prev) => (prev === sectionFromQuery ? prev : sectionFromQuery))
      return
    }

    const next = new URLSearchParams(searchParams)
    next.set('section', SETTINGS_SECTION_SLUG_BY_ID[activeSection])
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams, activeSection, singleSection])

  const navigateToSection = useCallback(
    (section: SettingsSection) => {
      if (singleSection) {
        if (section === singleSection) return
        navigate(`/settings?section=${SETTINGS_SECTION_SLUG_BY_ID[section]}`)
        return
      }
      startTransition(() => {
        setActiveSection(section)
        const next = new URLSearchParams(searchParams)
        next.set('section', SETTINGS_SECTION_SLUG_BY_ID[section])
        setSearchParams(next, { replace: true })
      })
    },
    [searchParams, setSearchParams, singleSection, navigate],
  )

  useEffect(() => {
    if (!shopifyOAuthErrorEncoded) return
    setShopifyBusy(false)
    setActiveSection('integrations')
    setIntegrationsPlatform('shopify')
    setShopifyFeedback({ type: 'err', text: decodeURIComponent(shopifyOAuthErrorEncoded) })
    sessionStorage.removeItem('erp:shopify-oauth-pending')
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete('oauth_error')
        if (!singleSection) {
          next.set('section', SETTINGS_SECTION_SLUG_BY_ID.integrations)
        }
        return next
      },
      { replace: true },
    )
  }, [shopifyOAuthErrorEncoded, setSearchParams, singleSection])

  useEffect(() => {
    if (!shopifyOAuthConnected) return
    if (!token) return

    let cancelled = false
    sessionStorage.removeItem('erp:shopify-oauth-pending')
    setShopifyBusy(false)
    setActiveSection('integrations')
    setIntegrationsPlatform('shopify')
    const domain = shopifyOAuthShopDomain
    setShopifyFeedback({
      type: 'ok',
      text: domain
        ? `Boutique connectée : ${domain}`
        : 'Boutique Shopify connectée.',
    })
    invalidateShopifyStoresSessionCache()

    void (async () => {
      try {
        await loadShopifyStores(true)
        await loadChannelIntegrations()
      } finally {
        if (cancelled) return
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev)
            if (next.get('connected') !== 'true') return next
            next.delete('connected')
            next.delete('shopDomain')
            if (!singleSection) {
              next.set('section', SETTINGS_SECTION_SLUG_BY_ID.integrations)
            }
            return next
          },
          { replace: true },
        )
      }
    })()

    return () => {
      cancelled = true
    }
  }, [
    token,
    shopifyOAuthConnected,
    shopifyOAuthShopDomain,
    setSearchParams,
    loadShopifyStores,
    loadChannelIntegrations,
    singleSection,
  ])

  useEffect(() => {
    if (!token) return
    if (shopifyOAuthConnected) return
    if (sessionStorage.getItem('erp:shopify-oauth-pending') !== '1') return
    sessionStorage.removeItem('erp:shopify-oauth-pending')
    setShopifyBusy(false)
    setActiveSection('integrations')
    setIntegrationsPlatform('shopify')
    setShopifyFeedback({
      type: 'ok',
      text: 'Boutique connectée. Synchronisation des données…',
    })
    invalidateShopifyStoresSessionCache()
    void (async () => {
      await loadShopifyStores(true)
      await loadChannelIntegrations()
    })()
  }, [token, shopifyOAuthConnected, loadShopifyStores, loadChannelIntegrations])

  async function persistPartial(patch: Partial<UserPreferences>) {
    if (!token) return
    const generation = ++preferencesWriteGenerationRef.current
    try {
      const next = await patchPreferences(token, patch)
      if (generation !== preferencesWriteGenerationRef.current) return
      setPrefs(next)
      sessionCacheSet(SETTINGS_PREFS_CACHE_NS, 'me', next)
      if (patch.locale !== undefined || patch.timezone !== undefined) {
        applyLocaleAndTimezoneFromPrefs(next)
        notifyLocalePrefsChanged(next)
      }
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Enregistrement impossible'
      setPrefsError(msg)
      throw e
    }
  }

  async function updatePrefsField<K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) {
    const snapshot = prefs
    if (!snapshot) return
    const prev = snapshot[key]
    setPrefs({ ...snapshot, [key]: value })
    try {
      await persistPartial({ [key]: value } as Partial<UserPreferences>)
      setPrefsError(null)
    } catch {
      setPrefs({ ...snapshot, [key]: prev })
    }
  }

  async function updateUiPreferencesField<
    K extends 'fontScale' | 'cardDensity' | 'sidebarSize' | 'contentWidth',
  >(key: K, value: UserPreferences[K]) {
    const snapshot = prefs
    if (!snapshot) return
    const prev = snapshot[key]
    const next = { ...snapshot, [key]: value }
    setPrefs(next)
    persistUiPreferences({
      fontScale: next.fontScale,
      cardDensity: next.cardDensity,
      sidebarSize: next.sidebarSize,
      contentWidth: next.contentWidth,
    })
    try {
      await persistPartial({ [key]: value } as Partial<UserPreferences>)
      setPrefsError(null)
    } catch {
      const reverted = { ...snapshot, [key]: prev }
      setPrefs(reverted)
      persistUiPreferences({
        fontScale: reverted.fontScale,
        cardDensity: reverted.cardDensity,
        sidebarSize: reverted.sidebarSize,
        contentWidth: reverted.contentWidth,
      })
    }
  }

  async function handleRevoke(id: string) {
    if (!token) return
    setSessionBusyId(id)
    try {
      await revokeSession(token, id)
      await loadSessions(true)
    } catch (e) {
      setSessionsError(e instanceof ApiError ? e.message : 'Erreur')
    } finally {
      setSessionBusyId(null)
    }
  }

  async function handleRevokeOthers() {
    if (!token) return
    if (
      !window.confirm(
        'Révoquer toutes les autres sessions ? Les appareils concernés devront se reconnecter.',
      )
    ) {
      return
    }
    setRevokingOthers(true)
    try {
      await revokeOtherSessions(token)
      await loadSessions(true)
    } catch (e) {
      setSessionsError(e instanceof ApiError ? e.message : 'Erreur')
    } finally {
      setRevokingOthers(false)
    }
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault()
    setEmailFeedback(null)
    if (!token || !user?.isSuperAdmin) return
    const nextEmail = emailDraft.trim()
    const nextFullName = fullNameDraft.trim()
    const currentEmail = (user.email ?? '').trim()
    const currentFullName = (user.fullName ?? '').trim()
    if (nextEmail === currentEmail && nextFullName === currentFullName) {
      setEmailFeedback({ type: 'err', text: 'Aucune modification detectee.' })
      return
    }
    setEmailSaving(true)
    try {
      try {
        await patchProfile(token, {
          email: nextEmail,
          fullName: nextFullName,
          currentPassword: emailPwd,
        })
      } catch (err) {
        if (
          err instanceof ApiError &&
          err.message.includes('Cannot PATCH /users/me/profile')
        ) {
          const emailChanged = nextEmail !== currentEmail
          const fullNameChanged = nextFullName !== currentFullName
          if (emailChanged) {
            await patchEmail(token, nextEmail, emailPwd)
          }
          if (fullNameChanged) {
            setEmailFeedback({
              type: 'err',
              text: 'Le backend doit etre redemarre pour activer la mise a jour du nom.',
            })
            return
          }
        } else {
          throw err
        }
      }
      setEmailPwd('')
      await refreshUser()
      setEmailFeedback({ type: 'ok', text: 'Profil mis a jour.' })
    } catch (err) {
      setEmailFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Échec de la mise à jour',
      })
    } finally {
      setEmailSaving(false)
    }
  }

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault()
    setPwdFeedback(null)
    if (!token) return
    if (newPassword !== confirmPassword) {
      setPwdFeedback({ type: 'err', text: 'Les nouveaux mots de passe ne correspondent pas.' })
      return
    }
    if (newPassword.length < 8) {
      setPwdFeedback({ type: 'err', text: 'Le nouveau mot de passe doit faire au moins 8 caractères.' })
      return
    }
    setPwdSubmitting(true)
    try {
      await patchPassword(token, currentPassword, newPassword)
      setPwdFeedback({ type: 'ok', text: 'Mot de passe mis à jour.' })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    } catch (err) {
      setPwdFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Échec de la mise à jour',
      })
    } finally {
      setPwdSubmitting(false)
    }
  }

  async function handleShopifyConnect(e: React.FormEvent) {
    e.preventDefault()
    if (!token || !shopDomainDraft.trim()) return
    setShopifyFeedback(null)

    const normalizedDraft = tryNormalizeShopifyDomainDraft(shopDomainDraft.trim())
    if (
      normalizedDraft &&
      shopifyStores.some((s) => s.shopDomain === normalizedDraft && s.isActive)
    ) {
      setShopifyFeedback({
        type: 'err',
        text: 'Cette boutique est déjà dans la liste des boutiques connectées.',
      })
      return
    }

    setShopifyBusy(true)
    try {
      const { authUrl } = await startShopifyOAuth(token, shopDomainDraft.trim())
      invalidateShopifyStoresSessionCache()
      sessionStorage.setItem('erp:shopify-oauth-pending', '1')
      window.location.assign(authUrl)
      window.setTimeout(() => setShopifyBusy(false), 3000)
    } catch (err) {
      setShopifyFeedback({
        type: 'err',
        text:
          err instanceof ApiError
            ? err.message
            : 'Impossible de lancer la connexion à Shopify.',
      })
      setShopifyBusy(false)
    }
  }

  const loadDeveloperCredentials = useCallback(async () => {
    if (!token || !user?.isSuperAdmin) return
    setDeveloperLoading(true)
    setDeveloperError(null)
    try {
      const rows = await getDeveloperApiCredentials(token)
      setDeveloperCredentials(rows)
    } catch (e) {
      setDeveloperError(e instanceof ApiError ? e.message : 'Chargement des cles impossible.')
    } finally {
      setDeveloperLoading(false)
    }
  }, [token, user?.isSuperAdmin])

  useEffect(() => {
    if (activeSection !== 'developer') return
    void loadDeveloperCredentials()
  }, [activeSection, loadDeveloperCredentials])

  async function generateDeveloperCredentials() {
    if (!token || !user?.isSuperAdmin || developerCredentials.length >= DEVELOPER_KEYS_LIMIT) return
    setDeveloperError(null)
    setDeveloperGenerating(true)
    try {
      const next = await createDeveloperApiCredential(token)
      setDeveloperCredentials(next)
    } catch (e) {
      setDeveloperError(e instanceof ApiError ? e.message : 'Generation de cle impossible.')
    } finally {
      setDeveloperGenerating(false)
    }
  }

  async function removeDeveloperCredential(id: string) {
    if (!token || !user?.isSuperAdmin) return
    setDeveloperError(null)
    setDeveloperDeletingId(id)
    try {
      const next = await deleteDeveloperApiCredential(token, id)
      setDeveloperCredentials(next)
    } catch (e) {
      setDeveloperError(e instanceof ApiError ? e.message : 'Suppression de cle impossible.')
    } finally {
      setDeveloperDeletingId(null)
    }
  }

  async function copyDeveloperValue(fieldId: string, value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedDeveloperField(fieldId)
      window.setTimeout(() => {
        setCopiedDeveloperField((current) => (current === fieldId ? null : current))
      }, 1400)
    } catch {
      // silently ignore clipboard failures
    }
  }

  function toggleDeveloperSecretVisibility(credentialId: string) {
    setVisibleDeveloperSecrets((prev) => {
      const next = new Set(prev)
      if (next.has(credentialId)) next.delete(credentialId)
      else next.add(credentialId)
      return next
    })
  }

  function storeDisplayName(store: ShopifyStore) {
    return store.storeName?.trim() || store.shopDomain
  }

  function fulfillmentLabelByIntegrationId(channelIntegrationId: string): {
    label: string
    partner: string | null
    confirmation: string | null
  } {
    const cfg = fulfillmentSettingsByStore.find(
      (row) => row.channelIntegrationId === channelIntegrationId,
    )
    if (!cfg || cfg.fulfillmentActiveModes.length === 0) {
      return { label: 'Non configure', partner: null, confirmation: null }
    }
    const mode = cfg.fulfillmentActiveModes[0]
    return {
      label: fulfillmentModeDisplayLabels[mode as FulfillmentModeId] ?? mode,
      partner: cfg.fulfillmentCenterPartner ?? cfg.deliveryCompanyPartner ?? null,
      confirmation:
        cfg.fulfillmentCenterConfirmationMode === 'FULFILLMENT_CENTER'
          ? 'FC gere'
          : cfg.fulfillmentCenterConfirmationMode === 'INTERNAL_TEAM'
            ? 'Equipe interne'
            : null,
    }
  }

  function deleteStorePhrase(store: ShopifyStore) {
    return `delete ${storeDisplayName(store)}`
  }

  function openDeleteStoreModal(store: ShopifyStore) {
    setDeleteStoreTarget(store)
    setDeleteStoreConfirmText('')
    setDeleteStoreError(null)
  }

  function closeDeleteStoreModal() {
    if (deleteStoreBusy) return
    setDeleteStoreTarget(null)
    setDeleteStoreConfirmText('')
    setDeleteStoreError(null)
  }

  async function confirmDeleteStore() {
    if (!token || !deleteStoreTarget || deleteStoreBusy) return
    const expected = deleteStorePhrase(deleteStoreTarget).trim().toLowerCase()
    if (deleteStoreConfirmText.trim().toLowerCase() !== expected) {
      setDeleteStoreError(`Saisissez exactement: ${deleteStorePhrase(deleteStoreTarget)}`)
      return
    }
    setDeleteStoreBusy(true)
    setDeleteStoreError(null)
    try {
      await deleteShopifyStore(
        token,
        deleteStoreTarget.id,
        user?.tenantId ?? deleteStoreTarget.tenantId,
      )
      setShopifyFeedback({
        type: 'ok',
        text: `Boutique supprimée : ${storeDisplayName(deleteStoreTarget)}`,
      })
      closeDeleteStoreModal()
      await loadShopifyStores(true)
      await loadChannelIntegrations()
      try {
        const rows = await listFulfillmentAppSettingsAll(token)
        setFulfillmentSettingsByStore(rows)
      } catch {
        setFulfillmentSettingsByStore([])
      }
      emitFulfillmentChanged()
    } catch (err) {
      setDeleteStoreError(err instanceof ApiError ? err.message : 'Suppression impossible.')
    } finally {
      setDeleteStoreBusy(false)
    }
  }

  const menuItems: Array<{ id: SettingsSection; label: string; icon: ReactNode }> = [
    { id: 'profile', label: 'Profil', icon: <UserRound className="size-4" aria-hidden /> },
    { id: 'security', label: 'Mot de passe', icon: <KeyRound className="size-4" aria-hidden /> },
    { id: 'integrations', label: 'Boutique', icon: <Store className="size-4" aria-hidden /> },
    { id: 'fulfillment', label: 'Fulfillment', icon: <Truck className="size-4" aria-hidden /> },
    { id: 'hr_remuneration', label: 'RH & Rémunération', icon: <Briefcase className="size-4" aria-hidden /> },
    { id: 'sessions', label: 'Sessions', icon: <Laptop className="size-4" aria-hidden /> },
    { id: 'notifications', label: 'Notifications', icon: <Bell className="size-4" aria-hidden /> },
    { id: 'appearance', label: 'Apparence & langue', icon: <Palette className="size-4" aria-hidden /> },
    { id: 'developer', label: 'Developpeurs', icon: <CodeXml className="size-4" aria-hidden /> },
  ]
  const sortedSessions = useMemo(() => {
    return [...sessions].sort((a, b) => {
      if (a.current !== b.current) return a.current ? -1 : 1
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    })
  }, [sessions])
  return (
    <div className="space-y-5 pb-8">
      {pendingFcConfirmationMode ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="presentation">
          <button
            type="button"
            className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
            aria-label="Fermer la fenêtre"
            onClick={() => setPendingFcConfirmationMode(null)}
          />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-md rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card"
          >
            <div className="border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
              <h3 className="text-base font-semibold text-[#1F2937] dark:text-foreground">
                Confirmer le changement
              </h3>
              <p className="mt-1 text-sm text-[#6B7280] dark:text-muted-foreground">
                Voulez-vous vraiment changer le mode de confirmation des commandes ?
              </p>
              <p className="mt-2 text-xs text-[#4B5563] dark:text-muted-foreground">
                {pendingFcConfirmationMode === 'INTERNAL_TEAM'
                  ? 'Equipe interne: vos agents confirment les commandes, puis la preparation/expedition reste geree via le fulfillment center.'
                  : 'Fulfillment center: chaque commande est envoyee automatiquement au fulfillment center pour confirmation et expedition.'}
              </p>
            </div>
            <div className="flex justify-end gap-2 px-5 py-4">
              <Button
                type="button"
                variant="outline"
                className="rounded-lg"
                onClick={() => setPendingFcConfirmationMode(null)}
              >
                Annuler
              </Button>
              <Button
                type="button"
                className={cn(academyPrimarySolidButtonClass)}
                onClick={() => {
                  const nextMode = pendingFcConfirmationMode
                  setSelectedFcConfirmationMode(nextMode)
                  setPendingFcConfirmationMode(null)
                  setFulfillmentSelectionError(null)
                  void saveFulfillmentSettings(
                    Array.from(selectedFulfillmentModes),
                    selectedFulfillmentCenterId,
                    nextMode,
                    selectedDeliveryCompanyId,
                    { silent: true },
                  )
                }}
              >
                Confirmer
              </Button>
            </div>
          </div>
        </div>
      ) : null}
      {pendingFulfillmentCenterId ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="presentation">
          <button
            type="button"
            className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
            aria-label="Fermer la fenêtre"
            onClick={() => setPendingFulfillmentCenterId(null)}
          />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-md rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card"
          >
            <div className="border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
              <h3 className="text-base font-semibold text-[#1F2937] dark:text-foreground">
                Confirmer le changement
              </h3>
              <p className="mt-1 text-sm text-[#6B7280] dark:text-muted-foreground">
                Voulez-vous vraiment changer le fulfillment center actif ?
              </p>
              <p className="mt-2 text-xs text-[#4B5563] dark:text-muted-foreground">
                Nouveau centre: {fulfillmentCenterOptions.find((c) => c.id === pendingFulfillmentCenterId)?.name}
              </p>
            </div>
            <div className="flex justify-end gap-2 px-5 py-4">
              <Button
                type="button"
                variant="outline"
                className="rounded-lg"
                onClick={() => setPendingFulfillmentCenterId(null)}
              >
                Annuler
              </Button>
              <Button
                type="button"
                className={cn(academyPrimarySolidButtonClass)}
                onClick={() => {
                  const nextCenter = pendingFulfillmentCenterId
                  setSelectedFulfillmentCenterId(nextCenter)
                  setPendingFulfillmentCenterId(null)
                  setFulfillmentSelectionError(null)
                  void saveFulfillmentSettings(
                    Array.from(selectedFulfillmentModes),
                    nextCenter,
                    selectedFcConfirmationMode,
                    selectedDeliveryCompanyId,
                    { silent: true },
                  )
                }}
              >
                Confirmer
              </Button>
            </div>
          </div>
        </div>
      ) : null}
      {pendingDeliveryCompanyId ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="presentation">
          <button
            type="button"
            className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
            aria-label="Fermer la fenêtre"
            onClick={() => setPendingDeliveryCompanyId(null)}
          />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-md rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card"
          >
            <div className="border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
              <h3 className="text-base font-semibold text-[#1F2937] dark:text-foreground">
                Confirmer le changement
              </h3>
              <p className="mt-1 text-sm text-[#6B7280] dark:text-muted-foreground">
                Voulez-vous vraiment changer la societe de livraison ?
              </p>
              <p className="mt-2 text-xs text-[#4B5563] dark:text-muted-foreground">
                Nouveau partenaire:{' '}
                {deliveryCompanyOptions.find((c) => c.id === pendingDeliveryCompanyId)?.name}
              </p>
            </div>
            <div className="flex justify-end gap-2 px-5 py-4">
              <Button
                type="button"
                variant="outline"
                className="rounded-lg"
                onClick={() => setPendingDeliveryCompanyId(null)}
              >
                Annuler
              </Button>
              <Button
                type="button"
                className={cn(academyPrimarySolidButtonClass)}
                onClick={() => {
                  const nextCompany = pendingDeliveryCompanyId
                  setSelectedDeliveryCompanyId(nextCompany)
                  setPendingDeliveryCompanyId(null)
                  setFulfillmentSelectionError(null)
                  void saveFulfillmentSettings(
                    Array.from(selectedFulfillmentModes),
                    selectedFulfillmentCenterId,
                    selectedFcConfirmationMode,
                    nextCompany,
                    { silent: true },
                  )
                }}
              >
                Confirmer
              </Button>
            </div>
          </div>
        </div>
      ) : null}
      {pendingFulfillmentImpact ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="presentation">
          <button
            type="button"
            className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
            aria-label="Fermer la fenêtre"
            onClick={() => setPendingFulfillmentImpact(null)}
          />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-md rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card"
          >
            <div className="border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
              <h3 className="text-base font-semibold text-[#1F2937] dark:text-foreground">
                <span aria-hidden>⚠️ </span>
                Changement de configuration
              </h3>
              <p className="mt-3 text-sm text-[#1F2937] dark:text-foreground">
                Vous avez{' '}
                <strong>{pendingFulfillmentImpact.impact.inProgressOrders}</strong> commande(s) en cours sous «{' '}
                {pendingFulfillmentImpact.headlineModeLabel} ».
                {pendingFulfillmentImpact.impact.pendingPackOrders > 0 ? (
                  <>
                    {' '}
                    Dont <strong>{pendingFulfillmentImpact.impact.pendingPackOrders}</strong> flux pick-pack encore
                    actif(s).
                  </>
                ) : null}
              </p>
              <p className="mt-3 text-sm text-[#4B5563] dark:text-muted-foreground">
                Ces commandes continueront sous leur configuration actuelle jusqu&apos;à livraison. Seules les
                nouvelles commandes utiliseront la nouvelle configuration.
              </p>
            </div>
            <div className="flex justify-end gap-2 px-5 py-4">
              <Button
                type="button"
                variant="outline"
                className="rounded-lg"
                onClick={() => setPendingFulfillmentImpact(null)}
              >
                Annuler
              </Button>
              <Button
                type="button"
                className={cn(academyPrimarySolidButtonClass)}
                disabled={fulfillmentModesBusy}
                onClick={() => {
                  const payload = pendingFulfillmentImpact
                  setPendingFulfillmentImpact(null)
                  if (!payload) return
                  setFulfillmentModesBusy(true)
                  void persistModesFromSet(new Set(payload.nextModes)).finally(() => {
                    setFulfillmentModesBusy(false)
                    startTransition(() => {
                      const n = new Set(payload.nextModes)
                      setActiveConfigMode((prev) => {
                        if (payload.focusModeId && n.has(payload.focusModeId)) return payload.focusModeId
                        return n.has(prev) ? prev : (Array.from(n)[0] ?? 'FULFILLMENT_CENTER')
                      })
                    })
                  })
                }}
              >
                Confirmer le changement
              </Button>
            </div>
          </div>
        </div>
      ) : null}
      {deleteStoreTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
          role="presentation"
        >
          <button
            type="button"
            className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
            aria-label="Fermer la fenêtre"
            onClick={closeDeleteStoreModal}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${emailId}-delete-store-title`}
            className="relative z-10 w-full max-w-md rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card"
          >
            <div className="border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
              <h2 id={`${emailId}-delete-store-title`} className="text-lg font-semibold text-[#1F2937] dark:text-foreground">
                Supprimer cette boutique
              </h2>
              <p className="mt-1 text-sm text-[#6B7280] dark:text-muted-foreground">
                Cette action désactive <strong>{storeDisplayName(deleteStoreTarget)}</strong>.
              </p>
            </div>
            <div className="space-y-3 px-5 py-4">
              <p className="text-sm text-[#1F2937] dark:text-foreground">
                Confirmez en tapant: <code className="rounded bg-muted px-1 py-0.5">{deleteStorePhrase(deleteStoreTarget)}</code>
              </p>
              <Input
                value={deleteStoreConfirmText}
                onChange={(e) => setDeleteStoreConfirmText(e.target.value)}
                placeholder={deleteStorePhrase(deleteStoreTarget)}
                disabled={deleteStoreBusy}
                className="h-10 rounded-lg"
              />
              {deleteStoreError ? (
                <p className="text-sm text-destructive" role="alert">
                  {deleteStoreError}
                </p>
              ) : null}
            </div>
            <div className="flex justify-end gap-2 border-t border-[#E5E7EB] bg-[#FAFAFA] px-5 py-4 dark:border-border dark:bg-muted/30">
              <Button type="button" variant="outline" className="rounded-lg" onClick={closeDeleteStoreModal} disabled={deleteStoreBusy}>
                Annuler
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="rounded-lg"
                onClick={confirmDeleteStore}
                disabled={deleteStoreBusy || deleteStoreConfirmText.trim().toLowerCase() !== deleteStorePhrase(deleteStoreTarget).trim().toLowerCase()}
              >
                {deleteStoreBusy ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    Suppression…
                  </>
                ) : (
                  <>
                    <Trash2 className="size-4" aria-hidden />
                    Supprimer
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
      {pendingDeveloperDeleteId ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="presentation">
          <button
            type="button"
            className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
            aria-label="Fermer la fenêtre"
            onClick={() => setPendingDeveloperDeleteId(null)}
          />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-md rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card"
          >
            <div className="border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
              <h3 className="text-base font-semibold text-[#1F2937] dark:text-foreground">
                Supprimer cette cle ?
              </h3>
              <p className="mt-1 text-sm text-[#6B7280] dark:text-muted-foreground">
                Cette action supprimera definitivement la paire API Key / Secret Key.
              </p>
            </div>
            <div className="flex justify-end gap-2 px-5 py-4">
              <Button
                type="button"
                variant="outline"
                className="rounded-lg"
                onClick={() => setPendingDeveloperDeleteId(null)}
              >
                Annuler
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="rounded-lg"
                onClick={() => {
                  void removeDeveloperCredential(pendingDeveloperDeleteId)
                  setPendingDeveloperDeleteId(null)
                }}
                disabled={developerDeletingId === pendingDeveloperDeleteId}
              >
                {developerDeletingId === pendingDeveloperDeleteId ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    Suppression…
                  </>
                ) : (
                  'Supprimer'
                )}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
      <div className={cn('grid grid-cols-1 gap-6 lg:items-start', !singleSection && 'lg:grid-cols-12')}>
        {!singleSection ? (
        <aside className="space-y-6 lg:hidden">
          <article className={cn(academyCard, 'p-3')}>
            <nav className="space-y-1">
              {menuItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateToSection(item.id)}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors',
                    activeSection === item.id
                      ? 'bg-[#1F2937]/10 font-medium text-[#1F2937] dark:bg-primary/15 dark:text-foreground'
                      : 'text-[#4B5563] hover:bg-[#F3F4F6] dark:text-muted-foreground dark:hover:bg-muted/60',
                  )}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  <ChevronRight className="ml-auto size-3.5 opacity-70" aria-hidden />
                </button>
              ))}
            </nav>
          </article>

        </aside>
        ) : null}

        <div className={cn('space-y-6', !singleSection && 'lg:col-span-12')}>
          {activeSection === 'profile' ? (
          <article className={cn(academyCard)}>
            <header className={cn('border-b border-[#E5E7EB] px-5 py-4 dark:border-border')}>
              <p className="min-w-0 text-sm leading-relaxed text-[#6B7280] dark:text-muted-foreground">
                {user?.isSuperAdmin
                  ? 'Super admin : vous pouvez mettre a jour votre nom et votre adresse e-mail (mot de passe actuel requis).'
                  : 'Identifiant synchronisé avec votre compte ERP.'}
              </p>
            </header>
            <div className="space-y-5 px-5 py-5">
              {user?.isSuperAdmin ? (
                <form onSubmit={handleEmailSubmit} className="space-y-4">
                  <div className="space-y-2">
                    <label htmlFor={`${emailId}-fullname`} className="text-sm font-medium text-[#1F2937] dark:text-foreground">
                      Nom complet
                    </label>
                    <Input
                      id={`${emailId}-fullname`}
                      type="text"
                      autoComplete="name"
                      value={fullNameDraft}
                      onChange={(e) => setFullNameDraft(e.target.value)}
                      className="h-10 rounded-lg border-[#E5E7EB] bg-white dark:border-border dark:bg-background"
                      placeholder="Ex: Ahmed Ben Ali"
                    />
                  </div>
                  <div className="space-y-2">
                    <label htmlFor={emailId} className="text-sm font-medium text-[#1F2937] dark:text-foreground">
                      Adresse e-mail
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#9CA3AF]" aria-hidden />
                      <Input
                        id={emailId}
                        type="email"
                        autoComplete="email"
                        value={emailDraft}
                        onChange={(e) => setEmailDraft(e.target.value)}
                        className="h-10 rounded-lg border-[#E5E7EB] bg-white pl-10 dark:border-border dark:bg-background"
                        required
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label
                      htmlFor={`${emailId}-pwd`}
                      className="text-sm font-medium text-[#1F2937] dark:text-foreground"
                    >
                      Mot de passe actuel (confirmation)
                    </label>
                    <Input
                      id={`${emailId}-pwd`}
                      type="password"
                      autoComplete="current-password"
                      value={emailPwd}
                      onChange={(e) => setEmailPwd(e.target.value)}
                      className="h-10 rounded-lg"
                      required
                      placeholder="Requis pour valider le changement"
                    />
                  </div>
                  {emailFeedback ? (
                    <p
                      className={cn(
                        'text-sm',
                        emailFeedback.type === 'ok' ? 'text-[#2E7D32]' : 'text-destructive',
                      )}
                      role={emailFeedback.type === 'err' ? 'alert' : 'status'}
                    >
                      {emailFeedback.text}
                    </p>
                  ) : null}
                  <Button
                    type="submit"
                    variant="outline"
                    className="rounded-lg"
                    disabled={emailSaving}
                  >
                    {emailSaving ? (
                      <>
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                        Enregistrement…
                      </>
                    ) : (
                      'Mettre a jour le profil'
                    )}
                  </Button>
                </form>
              ) : (
                <div className="space-y-2">
                  <label htmlFor={`${emailId}-ro`} className="text-sm font-medium text-[#1F2937] dark:text-foreground">
                    Adresse e-mail
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#9CA3AF]" aria-hidden />
                    <Input
                      id={`${emailId}-ro`}
                      readOnly
                      value={user?.email ?? ''}
                      className="h-10 rounded-lg border-[#E5E7EB] bg-[#F9FAFB] pl-10 dark:border-border dark:bg-muted/40"
                    />
                  </div>
                  <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
                    La modification d’e-mail est réservée aux super administrateurs. Contactez un super admin pour
                    mettre à jour votre adresse.
                  </p>
                </div>
              )}
            </div>
          </article>
          ) : null}

          {activeSection === 'security' ? (
          <article className={cn(academyCard)}>
            <header className={cn('border-b border-[#E5E7EB] px-5 py-4 dark:border-border')}>
              <p className="min-w-0 text-sm leading-relaxed text-[#6B7280] dark:text-muted-foreground">
                Changez votre mot de passe ; la session reste valide après mise à jour.
              </p>
            </header>
            <form onSubmit={handlePasswordSubmit} className="space-y-4 px-5 py-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2">
                  <span className="text-sm font-medium text-[#1F2937] dark:text-foreground">Mot de passe actuel</span>
                  <Input
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="h-10 rounded-lg"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <span className="text-sm font-medium text-[#1F2937] dark:text-foreground">Nouveau mot de passe</span>
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="h-10 rounded-lg"
                    required
                    minLength={8}
                  />
                </div>
                <div className="space-y-2">
                  <span className="text-sm font-medium text-[#1F2937] dark:text-foreground">Confirmer</span>
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="h-10 rounded-lg"
                    required
                    minLength={8}
                  />
                </div>
              </div>
              {pwdFeedback ? (
                <p
                  className={cn(
                    'text-sm',
                    pwdFeedback.type === 'ok' ? 'text-[#2E7D32]' : 'text-destructive',
                  )}
                  role={pwdFeedback.type === 'err' ? 'alert' : 'status'}
                >
                  {pwdFeedback.text}
                </p>
              ) : null}
              <div className="flex justify-end">
                <Button
                  type="submit"
                  className={cn(academyPrimarySolidButtonClass)}
                  disabled={pwdSubmitting}
                >
                  {pwdSubmitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                      Mise à jour…
                    </>
                  ) : (
                    'Mettre à jour le mot de passe'
                  )}
                </Button>
              </div>
            </form>
          </article>
          ) : null}

          {activeSection === 'sessions' ? (
          <article className={cn(academyCard, 'p-6')}>
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-semibold text-[#1F2937] dark:text-foreground">Sessions actives</div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="shrink-0 rounded-lg"
                onClick={() => void loadSessions(true)}
                disabled={sessionsLoading}
                aria-label="Rafraîchir les sessions"
              >
                <RefreshCw className={cn('size-4', sessionsLoading && 'animate-spin')} aria-hidden />
              </Button>
            </div>
            <p className="mt-2 text-xs leading-snug text-[#6B7280] dark:text-muted-foreground">
              Une session active par adresse IP et appareil. Les reconnexions depuis le même poste remplacent la session précédente.
            </p>
            {sessionsError ? (
              <p className="mt-3 text-sm text-destructive" role="alert">
                {sessionsError}
              </p>
            ) : null}
            {sessionsLoading ? (
              <div className="mt-4 space-y-3 py-2">
                <SkeletonText lines={2} />
                <SkeletonListRow />
                <SkeletonListRow />
              </div>
            ) : (
              <ul className="mt-3 space-y-2">
                {sortedSessions.map((session) => {
                  const uaSummary = summarizeUserAgent(session.userAgent)
                  const ipLabel = formatSessionIp(session.ip)
                  const title = session.userAgent ?? undefined
                  return (
                    <li
                      key={session.id}
                      className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-sm dark:border-border dark:bg-muted/30"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="font-semibold tabular-nums text-[#1F2937] dark:text-foreground">
                              {ipLabel}
                            </span>
                            {session.current ? (
                              <Badge className="border-0 bg-[color-mix(in_srgb,var(--brand-orange)_14%,white)] text-[10px] font-semibold text-[var(--brand-orange)] dark:bg-primary/15 dark:text-primary">
                                Ici
                              </Badge>
                            ) : null}
                          </div>
                          <p
                            className="mt-0.5 truncate text-xs text-[#6B7280] dark:text-muted-foreground"
                            title={title}
                          >
                            {uaSummary}
                            <span className="text-[#9CA3AF]">
                              {' '}
                              · {formatSessionWhenCompact(session.createdAt)}
                            </span>
                          </p>
                        </div>
                        {!session.current ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="shrink-0 gap-1 rounded-lg text-destructive hover:bg-destructive/10"
                            disabled={sessionBusyId !== null}
                            onClick={() => void handleRevoke(session.id)}
                          >
                            {sessionBusyId === session.id ? (
                              <Loader2 className="size-3.5 animate-spin" aria-hidden />
                            ) : (
                              <Trash2 className="size-3.5" aria-hidden />
                            )}
                            Révoquer
                          </Button>
                        ) : null}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
            <Button
              type="button"
              variant="outline"
              className="mt-4 w-full rounded-lg"
              disabled={
                revokingOthers ||
                sessionsLoading ||
                sessions.filter((x) => !x.current).length === 0
              }
              onClick={handleRevokeOthers}
            >
              {revokingOthers ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  Révocation…
                </>
              ) : (
                'Révoquer les autres sessions'
              )}
            </Button>
          </article>
          ) : null}

          {activeSection === 'notifications' ? (
          <article className={cn(academyCard)}>
            <header className={cn('border-b border-[#E5E7EB] px-5 py-4 dark:border-border')}>
              <p className="min-w-0 text-sm leading-relaxed text-[#6B7280] dark:text-muted-foreground">
                Préférences stockées sur le serveur pour votre utilisateur.
              </p>
            </header>
            <div className="divide-y divide-[#E5E7EB] px-5 dark:divide-border">
              {prefsError ? (
                <div className="flex flex-wrap items-center gap-3 py-4">
                  <p className="text-sm text-destructive">{prefsError}</p>
                  <Button type="button" variant="outline" size="sm" className="rounded-lg" onClick={() => void loadPrefs(true)}>
                    Réessayer
                  </Button>
                </div>
              ) : null}
              {prefsLoading || !prefs ? (
                <div className="space-y-4 py-6">
                  <div className="flex items-center justify-between">
                    <SkeletonText lines={2} className="w-2/3" />
                    <Skeleton className="h-8 w-[52px] rounded-full" />
                  </div>
                  <div className="flex items-center justify-between">
                    <SkeletonText lines={2} className="w-2/3" />
                    <Skeleton className="h-8 w-[52px] rounded-full" />
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-4 py-4">
                    <div className="min-w-0">
                      <p id={`${emailId}-digest`} className="text-sm font-medium text-[#1F2937] dark:text-foreground">
                        Résumé hebdomadaire
                      </p>
                      <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
                        Synthèse activité et indicateurs clés par e-mail.
                      </p>
                    </div>
                    <ToggleSwitch
                      labelledBy={`${emailId}-digest`}
                      checked={prefs.weeklyDigest}
                      disabled={prefsLoading}
                      onCheckedChange={async (v) => {
                        setPrefs((p) => (p ? { ...p, weeklyDigest: v } : p))
                        try {
                          await persistPartial({ weeklyDigest: v })
                          setPrefsError(null)
                        } catch {
                          setPrefs((p) => (p ? { ...p, weeklyDigest: !v } : p))
                        }
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4 py-4">
                    <div className="min-w-0">
                      <p id={`${emailId}-sec`} className="text-sm font-medium text-[#1F2937] dark:text-foreground">
                        Alertes sécurité
                      </p>
                      <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
                        Connexions inhabituelles et changements de rôle.
                      </p>
                    </div>
                    <ToggleSwitch
                      labelledBy={`${emailId}-sec`}
                      checked={prefs.securityAlerts}
                      disabled={prefsLoading}
                      onCheckedChange={async (v) => {
                        setPrefs((p) => (p ? { ...p, securityAlerts: v } : p))
                        try {
                          await persistPartial({ securityAlerts: v })
                          setPrefsError(null)
                        } catch {
                          setPrefs((p) => (p ? { ...p, securityAlerts: !v } : p))
                        }
                      }}
                    />
                  </div>
                </>
              )}
            </div>
          </article>
          ) : null}

          {activeSection === 'fulfillment' ? (
          <article className={cn(academyCard)}>
            <header className={cn('border-b border-[#E5E7EB] px-5 py-4 dark:border-border')}>
              <p className="min-w-0 text-sm leading-relaxed text-[#6B7280] dark:text-muted-foreground">
                Configuration du modèle logistique par tenant et par flux commande.
              </p>
            </header>
            <div className="space-y-5 px-5 py-5">
              {fulfillmentFcBannerCount != null && fulfillmentFcBannerCount > 0 ? (
                <div className="flex flex-col gap-2 rounded-xl border border-sky-200/80 bg-sky-50/90 px-4 py-3 text-sm text-sky-950 dark:border-sky-800/60 dark:bg-sky-950/30 dark:text-sky-100">
                  <p>
                    <span aria-hidden>ℹ️ </span>
                    {fulfillmentFcBannerCount} commande{fulfillmentFcBannerCount > 1 ? 's sont' : ' est'} encore en
                    cours sous Fulfillment Center. Elles seront traitées normalement jusqu&apos;à leur livraison.
                  </p>
                  <Link
                    to="/sales?fulfillment_type=FULFILLMENT_CENTER"
                    className="inline-flex w-fit items-center gap-1 text-sm font-semibold text-[#1F2937] underline-offset-2 hover:underline dark:text-primary"
                  >
                    Voir ces commandes →
                  </Link>
                </div>
              ) : null}
              {channelIntegrations.length === 0 ? (
                <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/70 p-4 dark:border-border dark:bg-muted/20">
                  <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-sm text-[#92400E] dark:border-[#78350F] dark:bg-[#78350F]/20 dark:text-[#FCD34D]">
                    <p>
                      Aucune boutique connectée.{' '}
                      <Link to={INTEGRATIONS_SHOPIFY_PATH} className="font-medium underline">
                        Connectez une boutique Shopify
                      </Link>{' '}
                      d&apos;abord.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      className="mt-3 rounded-lg"
                      onClick={() => navigateToSection('integrations')}
                    >
                      Aller à Boutique
                    </Button>
                  </div>
                </div>
              ) : (
                <>
              <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-sm dark:border-border dark:bg-card dark:shadow-none">
                <label
                  htmlFor="fulfillment-store-picker"
                  className="block border-b border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-xs font-semibold text-[#1F2937] dark:border-border dark:bg-muted/25 dark:text-foreground"
                >
                  Configurer pour
                </label>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      id="fulfillment-store-picker"
                      type="button"
                      className={cn(
                        'flex w-full min-w-0 items-center gap-2.5 px-3 py-2.5 text-left text-sm font-medium text-[#1F2937] transition-colors',
                        'min-h-[48px] rounded-none border-0 bg-white hover:bg-[#FAFAFA]',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1F2937]/18 dark:bg-card dark:text-foreground dark:hover:bg-muted/20 dark:focus-visible:ring-primary/25',
                        'disabled:cursor-not-allowed disabled:opacity-60',
                      )}
                      disabled={channelIntegrations.length === 0 || fulfillmentStoreConfigLoading}
                    >
                      <span className="flex min-w-0 flex-1 items-center gap-2.5">
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-md border border-[#E5E7EB] bg-[#F3F4F6] text-[#1F2937] dark:border-border dark:bg-muted/40 dark:text-foreground">
                          <Store className="size-3.5" aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1 leading-tight">
                          <span className="block truncate">
                            {channelIntegrations.find((i) => i.id === selectedFulfillmentChannelIntegrationId)?.name ||
                              'Aucune boutique connectée'}
                          </span>
                          <span className="mt-0.5 block truncate font-mono text-[11px] font-normal text-[#6B7280] dark:text-muted-foreground">
                            {channelIntegrations.find((i) => i.id === selectedFulfillmentChannelIntegrationId)?.shopDomain ||
                              'Connectez une boutique pour configurer'}
                          </span>
                        </span>
                      </span>
                      <ChevronDown className="size-4 shrink-0 text-[#6B7280] dark:text-muted-foreground" aria-hidden />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="start"
                    className="w-[var(--radix-dropdown-menu-trigger-width)] rounded-xl border border-slate-200/80 bg-white/95 p-1.5 shadow-xl backdrop-blur-sm dark:border-border dark:bg-card/95"
                  >
                    {channelIntegrations.map((integration) => {
                      const active = integration.id === selectedFulfillmentChannelIntegrationId
                      return (
                        <DropdownMenuItem
                          key={integration.id}
                          className="mb-0.5 rounded-lg border border-transparent px-2 py-2 last:mb-0 focus:border-[#1F2937]/15 focus:bg-[#1F2937]/10"
                          onSelect={() => setSelectedFulfillmentChannelIntegrationId(integration.id)}
                        >
                          <Store className="size-4 text-[#1F2937] dark:text-primary" aria-hidden />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">{integration.name}</span>
                            {integration.shopDomain ? (
                              <span className="block truncate font-mono text-[11px] text-muted-foreground">
                                {integration.shopDomain}
                              </span>
                            ) : null}
                          </span>
                          {active ? <Check className="size-4 text-[#1F2937] dark:text-primary" aria-hidden /> : null}
                        </DropdownMenuItem>
                      )
                    })}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              {fulfillmentStoreConfigLoading ? (
                <div className="space-y-6" role="status" aria-live="polite" aria-busy="true">
                  <div className="rounded-xl border border-[#E5E7EB] bg-gradient-to-b from-[#FAFAFA] to-white p-4 dark:border-border dark:from-muted/20 dark:to-card">
                    <SkeletonText lines={2} className="max-w-lg" />
                    <div className="mt-3 flex justify-end">
                      <Skeleton className="h-6 w-28 rounded-full" />
                    </div>
                  </div>
                  <div className="grid items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    {[0, 1, 2, 3].map((i) => (
                      <Skeleton key={i} className="min-h-[148px] rounded-xl" />
                    ))}
                  </div>
                  <SkeletonCard className="border-[#E5E7EB] bg-[#FAFAFA]/40 dark:border-border dark:bg-muted/10" />
                </div>
              ) : (
                <div className="relative flex min-h-[120px] flex-col gap-6">
              <div className="rounded-xl border border-[#E5E7EB] bg-gradient-to-b from-[#FAFAFA] to-white p-4 dark:border-border dark:from-muted/20 dark:to-card">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#1F2937] dark:text-foreground">
                      Modeles logistiques actifs
                    </p>
                    <p className="mt-1 text-xs text-[#6B7280] dark:text-muted-foreground">
                      Choisissez comment ce tenant opere la logistique. Vous pouvez activer jusqu&apos;a{' '}
                      <strong>{FULFILLMENT_SELECTION_LIMIT} systemes</strong> en parallele.
                    </p>
                  </div>
                  <Badge
                    className={cn(
                      'h-6 border-0 px-2.5 text-[11px] font-semibold',
                      selectedFulfillmentModes.size >= FULFILLMENT_SELECTION_LIMIT
                        ? 'bg-[#1F2937]/12 text-[#1F2937] dark:bg-primary/20 dark:text-foreground'
                        : 'bg-[#EEF2FF] text-[#4338CA] dark:bg-primary/15 dark:text-foreground',
                    )}
                  >
                    {selectedFulfillmentModes.size}/{FULFILLMENT_SELECTION_LIMIT} selectionnes
                  </Badge>
                </div>
              </div>
              <div className="grid items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {fulfillmentModeCards.map((mode) => {
                  const isSelected = selectedFulfillmentModes.has(mode.id)
                  const isConfigActive = activeConfigMode === mode.id
                  const isEditing = isSelected && isConfigActive
                  const isActiveElsewhere = isSelected && !isConfigActive
                  const isConfiguringOff = !isSelected && isConfigActive
                  const externeCompanyLabel =
                    mode.id === 'LIVRAISON_EXTERNE' && selectedDeliveryCompanyId
                      ? deliveryCompanyDisplayName(selectedDeliveryCompanyId)
                      : null
                  const cardTitle =
                    externeCompanyLabel && externeCompanyLabel !== 'Transporteur externe'
                      ? externeCompanyLabel
                      : mode.title
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      aria-pressed={isSelected}
                      aria-current={isConfigActive ? 'step' : undefined}
                      onClick={() => {
                        startTransition(() => {
                          setActiveConfigMode(mode.id)
                        })
                      }}
                      disabled={Boolean(mode.disabled) || fulfillmentStoreConfigLoading || fulfillmentModesBusy}
                      className={cn(
                        'relative flex h-full min-h-[148px] flex-col overflow-hidden rounded-xl border-2 bg-white p-4 pt-5 text-left shadow-sm transition-all duration-200 dark:bg-card',
                        Boolean(mode.disabled) && 'cursor-not-allowed opacity-60',
                        isEditing &&
                          'border-emerald-500 bg-gradient-to-b from-emerald-50/95 to-white shadow-[0_10px_36px_-12px_rgba(16,185,129,0.45)] ring-0 dark:border-emerald-500/70 dark:from-emerald-950/50 dark:to-card dark:shadow-[0_12px_40px_-14px_rgba(16,185,129,0.35)]',
                        isActiveElsewhere &&
                          'border-emerald-400/85 bg-emerald-50/35 shadow-[0_2px_12px_-4px_rgba(16,185,129,0.2)] hover:border-emerald-500 dark:border-emerald-600/45 dark:bg-emerald-950/25 dark:hover:border-emerald-500/80',
                        isConfiguringOff &&
                          'border-sky-400 bg-gradient-to-b from-sky-50/90 to-white shadow-[0_8px_28px_-10px_rgba(14,165,233,0.35)] dark:border-sky-500/55 dark:from-sky-950/40 dark:to-card dark:shadow-[0_10px_32px_-12px_rgba(14,165,233,0.25)]',
                        !isSelected && !isConfigActive &&
                          'border-[#E5E7EB] hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md dark:border-border dark:hover:border-muted-foreground/30',
                      )}
                    >
                      <span
                        className={cn(
                          'pointer-events-none absolute inset-x-0 top-0 h-1.5 rounded-t-[10px]',
                          isEditing &&
                            'bg-gradient-to-r from-emerald-500 via-emerald-400 to-teal-500 dark:from-emerald-400 dark:via-emerald-500 dark:to-teal-400',
                          isConfiguringOff &&
                            'bg-gradient-to-r from-sky-500 via-sky-400 to-cyan-500 dark:from-sky-400 dark:to-cyan-500',
                          !isConfigActive && 'hidden',
                        )}
                        aria-hidden
                      />
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          {mode.icon}
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[#1F2937] dark:text-foreground">
                              {cardTitle}
                            </p>
                            {externeCompanyLabel && cardTitle !== mode.title ? (
                              <p className="truncate text-[10px] font-medium text-muted-foreground">
                                {mode.title}
                              </p>
                            ) : null}
                          </div>
                        </div>
                        <span
                          className={cn(
                            'inline-flex min-h-6 min-w-[3.25rem] shrink-0 items-center justify-center rounded-full border px-2 text-[10px] font-semibold uppercase tracking-wide',
                            mode.disabled
                              ? 'border-[#E5E7EB] bg-[#F3F4F6] text-[#9CA3AF] dark:border-border dark:bg-muted/20 dark:text-muted-foreground'
                              : isEditing
                                ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm dark:border-emerald-400 dark:bg-emerald-500 dark:text-emerald-950'
                                : isActiveElsewhere
                                  ? 'border-emerald-500/70 bg-emerald-100 text-emerald-900 dark:border-emerald-500/50 dark:bg-emerald-950/50 dark:text-emerald-100'
                                  : isConfiguringOff
                                    ? 'border-sky-500/70 bg-sky-100 text-sky-900 dark:border-sky-400/60 dark:bg-sky-950/45 dark:text-sky-100'
                                    : 'border-[#FECACA] bg-[#FEE2E2] text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#7F1D1D]/30 dark:text-[#FCA5A5]',
                          )}
                        >
                          {mode.disabled
                            ? 'Bientot'
                            : isEditing
                              ? 'Actif'
                              : isActiveElsewhere
                                ? 'Actif'
                                : isConfiguringOff
                                  ? 'Edition'
                                  : 'Off'}
                        </span>
                      </div>
                      <p className="mt-2 line-clamp-3 text-xs text-[#6B7280] dark:text-muted-foreground">{mode.description}</p>
                      {isEditing ? (
                        <p className="mt-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-emerald-700 dark:text-emerald-300">
                          Configuration affichee ci-dessous
                        </p>
                      ) : isActiveElsewhere ? (
                        <p className="mt-2 text-[10px] font-medium text-emerald-800/90 dark:text-emerald-200/90">
                          Mode actif — ouvrez pour regler les options
                        </p>
                      ) : isConfiguringOff ? (
                        <p className="mt-2 text-[10px] font-medium text-sky-800 dark:text-sky-200/90">
                          Apercu des reglages — activez le mode pour l&apos;appliquer
                        </p>
                      ) : null}
                      {mode.id === 'FULFILLMENT_CENTER' && selectedFcConfirmationMode ? (
                        <p className="mt-1 text-[11px] font-medium text-[#6B7280] dark:text-muted-foreground">
                          Confirmation: {selectedFcConfirmationMode === 'INTERNAL_TEAM' ? 'Equipe interne' : 'Fulfillment center'}
                        </p>
                      ) : null}
                    </button>
                  )
                })}
              </div>
              <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/70 p-4 dark:border-border dark:bg-muted/20">
                <div className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] pb-3 dark:border-border">
                  <p className="text-sm font-semibold text-[#1F2937] dark:text-foreground">
                    Configuration du mode
                  </p>
                  <Badge variant="secondary" className="text-[10px]">
                    {fulfillmentModeDisplayLabels[activeConfigMode]}
                  </Badge>
                </div>
                {fulfillmentInactivePreviewLocked ? (
                  <div
                    className="mt-3 rounded-lg border border-amber-200/90 bg-amber-50/95 px-3 py-2.5 text-xs text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/30 dark:text-amber-100"
                    role="status"
                  >
                    <p className="font-semibold text-amber-950 dark:text-amber-50">
                      Limite de {FULFILLMENT_SELECTION_LIMIT} modeles actifs atteinte
                    </p>
                    <p className="mt-1.5 leading-relaxed text-amber-900/95 dark:text-amber-100/90">
                      Ce mode n&apos;est pas activé. Les choix ci-dessous sont indisponibles tant que vous n&apos;avez
                      pas libéré une place en desactivant un mode depuis les cartes ci-dessus. Pour modifier un mode
                      deja actif, selectionnez sa carte puis ajustez les options ici.
                    </p>
                  </div>
                ) : null}
                {activeConfigMode === 'FULFILLMENT_CENTER' ? (
                  <div className="mt-3 space-y-2">
                    <label className="text-xs font-medium text-[#1F2937] dark:text-foreground">
                      Fulfillment center partenaire (requis)
                    </label>
                    <div className="grid gap-2 sm:grid-cols-3">
                      {fulfillmentCenterOptions.map((center) => {
                        const active = selectedFulfillmentCenterId === center.id
                        return (
                          <button
                            key={center.id}
                            type="button"
                            aria-pressed={active}
                            disabled={fulfillmentInactivePreviewLocked || fulfillmentModesBusy}
                            onClick={() => {
                              if (center.id === selectedFulfillmentCenterId) return
                              setPendingFulfillmentCenterId(center.id)
                            }}
                            className={cn(
                              'rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-all duration-200',
                              active
                                ? 'border-[#86EFAC] bg-[#ECFDF5] text-[#166534] shadow-[0_2px_8px_rgba(34,197,94,0.14)] dark:border-[#166534] dark:bg-[#14532D]/25 dark:text-[#86EFAC]'
                                : 'border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#1F2937]/25 hover:bg-[#F9FAFB] dark:border-border dark:bg-background dark:text-muted-foreground dark:hover:bg-muted/30',
                              (fulfillmentInactivePreviewLocked || fulfillmentModesBusy) &&
                                'cursor-not-allowed opacity-50 hover:border-[#E5E7EB] hover:bg-white dark:hover:border-border dark:hover:bg-background',
                            )}
                          >
                            {center.name}
                          </button>
                        )
                      })}
                    </div>
                    <div className="pt-1 space-y-2">
                      <label className="text-xs font-medium text-[#1F2937] dark:text-foreground">
                        Confirmation des commandes
                      </label>
                      <div className="rounded-xl border border-[#E5E7EB] bg-white p-2 shadow-[0_1px_2px_rgba(31,41,55,0.06)] dark:border-border dark:bg-background dark:shadow-none">
                        <div className="grid gap-2 sm:grid-cols-2">
                          {fcConfirmationHandlingOptions.map((item) => {
                            const active = selectedFcConfirmationMode === item.id
                            return (
                              <button
                                key={item.id}
                                type="button"
                                disabled={fulfillmentInactivePreviewLocked || fulfillmentModesBusy}
                                onClick={() => {
                                  if (item.id === selectedFcConfirmationMode) return
                                  setPendingFcConfirmationMode(item.id)
                                }}
                                className={cn(
                                  'rounded-xl border px-3 py-2.5 text-left transition-all duration-200',
                                  active
                                    ? 'border-[#86EFAC] bg-[#ECFDF5] text-[#065F46] shadow-[0_2px_8px_rgba(34,197,94,0.16)] dark:border-[#166534] dark:bg-[#14532D]/20 dark:text-[#86EFAC]'
                                    : 'border-[#E5E7EB] bg-[#F9FAFB] text-[#4B5563] hover:border-[#D1D5DB] dark:border-border dark:bg-muted/20 dark:text-muted-foreground',
                                  (fulfillmentInactivePreviewLocked || fulfillmentModesBusy) &&
                                    'cursor-not-allowed opacity-50 hover:border-[#E5E7EB] dark:hover:border-border',
                                )}
                                aria-pressed={active}
                              >
                                <div className="flex items-center gap-3">
                                  <span
                                    className={cn(
                                      'relative inline-flex h-7 w-14 shrink-0 items-center rounded-full border transition-all duration-200',
                                      active
                                        ? 'border-[var(--brand-orange)] bg-[var(--brand-orange)]'
                                        : 'border-[#D1D5DB] bg-[#D1D5DB] dark:border-[#4B5563] dark:bg-[#4B5563]',
                                    )}
                                  >
                                    <span
                                      className={cn(
                                        'absolute top-1/2 size-6 -translate-y-1/2 rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.25)] transition-transform duration-200',
                                        active ? 'translate-x-7' : 'translate-x-0.5',
                                      )}
                                    />
                                    <span
                                      className={cn(
                                        'w-full px-2 text-[10px] font-bold uppercase tracking-wide',
                                        active ? 'text-white' : 'text-white/85',
                                      )}
                                    >
                                      {active ? 'ON' : 'OFF'}
                                    </span>
                                  </span>
                                  <span className="min-w-0 text-xs font-semibold leading-tight">
                                    {item.name}
                                  </span>
                                </div>
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    </div>
                    <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
                      Ce mode externalise la preparation et le stock.
                    </p>
                    <div className="flex flex-wrap justify-end gap-2 pt-2">
                      {selectedFulfillmentModes.has('FULFILLMENT_CENTER') ? (
                        <Button
                          type="button"
                          variant="outline"
                          className="rounded-lg"
                          disabled={fulfillmentModesBusy}
                          onClick={() => void deactivateFulfillmentMode('FULFILLMENT_CENTER')}
                        >
                          Desactiver ce mode
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          className={cn(academyPrimarySolidButtonClass)}
                          disabled={fulfillmentModesBusy || fulfillmentInactivePreviewLocked}
                          title={
                            fulfillmentInactivePreviewLocked
                              ? 'Desactivez un mode actif pour en activer un autre.'
                              : undefined
                          }
                          onClick={() => void activateFulfillmentMode('FULFILLMENT_CENTER')}
                        >
                          Activer ce mode
                        </Button>
                      )}
                    </div>
                  </div>
                ) : null}
                {activeConfigMode === 'LIVRAISON_EXTERNE' ? (
                  <div className="mt-3 space-y-2">
                    <div className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs text-[#4B5563] dark:border-border dark:bg-background dark:text-muted-foreground">
                      <span className="font-semibold text-[#1F2937] dark:text-foreground">Source stock ERP.</span>{' '}
                      Vos quantités sont gérées dans Inventaire : création d&apos;articles, ajustements et corrections. Shopify sert au catalogue/import initial,
                      pas comme référence continue des niveaux.
                    </div>
                    <label className="text-xs font-medium text-[#1F2937] dark:text-foreground">
                      Societe de livraison (requis)
                    </label>
                    <div className="grid gap-2 sm:grid-cols-3">
                      {deliveryCompanyOptions.map((company) => {
                        const active = selectedDeliveryCompanyId === company.id
                        return (
                          <button
                            key={company.id}
                            type="button"
                            aria-pressed={active}
                            disabled={fulfillmentInactivePreviewLocked || fulfillmentModesBusy}
                            onClick={() => {
                              if (company.id === selectedDeliveryCompanyId) return
                              setPendingDeliveryCompanyId(company.id)
                            }}
                            className={cn(
                              'rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-all duration-200',
                              active
                                ? 'border-[#86EFAC] bg-[#ECFDF5] text-[#166534] shadow-[0_2px_8px_rgba(34,197,94,0.14)] dark:border-[#166534] dark:bg-[#14532D]/25 dark:text-[#86EFAC]'
                                : 'border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#1F2937]/25 hover:bg-[#F9FAFB] dark:border-border dark:bg-background dark:text-muted-foreground dark:hover:bg-muted/30',
                              (fulfillmentInactivePreviewLocked || fulfillmentModesBusy) &&
                                'cursor-not-allowed opacity-50 hover:border-[#E5E7EB] hover:bg-white dark:hover:border-border dark:hover:bg-background',
                            )}
                          >
                            {company.name}
                          </button>
                        )
                      })}
                    </div>
                    <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
                      Le stock reste chez vous, la livraison est confiee au partenaire.
                    </p>
                    <div className="flex flex-wrap justify-end gap-2 pt-2">
                      {selectedFulfillmentModes.has('LIVRAISON_EXTERNE') ? (
                        <Button
                          type="button"
                          variant="outline"
                          className="rounded-lg"
                          disabled={fulfillmentModesBusy}
                          onClick={() => void deactivateFulfillmentMode('LIVRAISON_EXTERNE')}
                        >
                          Desactiver ce mode
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          className={cn(academyPrimarySolidButtonClass)}
                          disabled={fulfillmentModesBusy || fulfillmentInactivePreviewLocked}
                          title={
                            fulfillmentInactivePreviewLocked
                              ? 'Desactivez un mode actif pour en activer un autre.'
                              : undefined
                          }
                          onClick={() => void activateFulfillmentMode('LIVRAISON_EXTERNE')}
                        >
                          Activer ce mode
                        </Button>
                      )}
                    </div>
                  </div>
                ) : null}
                {activeConfigMode === 'LIVRAISON_INTERNE' ? (
                  <div className="mt-3 space-y-2">
                    {internalDeliveryTeamLoading ? (
                      <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-xs text-[#4B5563] dark:border-border dark:bg-muted/20 dark:text-muted-foreground">
                        Verification de vos livreurs en cours...
                      </div>
                    ) : internalDeliveryTeamAssigned === false ? (
                      <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E] dark:border-[#78350F] dark:bg-[#78350F]/20 dark:text-[#FCD34D]">
                        Aucun livreur n&apos;est assigne pour le moment. Ajoutez des livreurs a votre equipe pour
                        demarrer LIVRAISON_INTERNE.
                      </div>
                    ) : (
                      <div className="rounded-lg border border-[#D1FAE5] bg-[#ECFDF5] px-3 py-2 text-xs text-[#065F46] dark:border-[#065F46] dark:bg-[#064E3B]/20 dark:text-[#6EE7B7]">
                        Vos livreurs sont assignes. Vos equipes gerent preparation et livraison.
                      </div>
                    )}
                    <div className="flex flex-wrap justify-end gap-2 pt-2">
                      {selectedFulfillmentModes.has('LIVRAISON_INTERNE') ? (
                        <Button
                          type="button"
                          variant="outline"
                          className="rounded-lg"
                          disabled={fulfillmentModesBusy}
                          onClick={() => void deactivateFulfillmentMode('LIVRAISON_INTERNE')}
                        >
                          Desactiver ce mode
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          className={cn(academyPrimarySolidButtonClass)}
                          disabled={fulfillmentModesBusy || fulfillmentInactivePreviewLocked}
                          title={
                            fulfillmentInactivePreviewLocked
                              ? 'Desactivez un mode actif pour en activer un autre.'
                              : undefined
                          }
                          onClick={() => void activateFulfillmentMode('LIVRAISON_INTERNE')}
                        >
                          Activer ce mode
                        </Button>
                      )}
                    </div>
                  </div>
                ) : null}
                {activeConfigMode === 'ERP_FULL_SERVICE' ? (
                  <div className="mt-3 rounded-lg border border-dashed border-[#E5E7EB] bg-white px-3 py-2 text-xs text-[#6B7280] dark:border-border dark:bg-background dark:text-muted-foreground">
                    Ce mode sera active prochainement avec un onboarding dedie.
                  </div>
                ) : null}
              </div>
                  {fulfillmentModesBusy ? (
                    <div className="absolute inset-0 z-[2] flex flex-col items-center justify-center gap-2 rounded-xl bg-white/80 backdrop-blur-[1px] dark:bg-background/80">
                      <Loader2 className="size-9 animate-spin text-[#1F2937] dark:text-primary" aria-hidden />
                      <span className="sr-only">Enregistrement fulfillment en cours</span>
                    </div>
                  ) : null}
                </div>
              )}
              {fulfillmentSelectionError ? (
                <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#7F1D1D]/20 dark:text-[#FCA5A5]">
                  {fulfillmentSelectionError}
                </div>
              ) : null}
              {token &&
              selectedFulfillmentChannelIntegrationId.trim() &&
              activeConfigMode !== 'LIVRAISON_INTERNE' ? (
                <FulfillmentCostSettingsBlock
                  token={token}
                  channelIntegrationId={selectedFulfillmentChannelIntegrationId.trim()}
                  activeModes={selectedFulfillmentModes}
                  fulfillmentCenterConfirmationMode={selectedFcConfirmationMode || null}
                />
              ) : null}
                </>
              )}
            </div>
          </article>
          ) : null}

          {activeSection === 'hr_remuneration' ? (
            <article className={cn(academyCard)}>
              <header className={cn('border-b border-[#E5E7EB] px-5 py-4 dark:border-border')}>
                <p className="min-w-0 text-sm leading-snug text-[#6B7280] dark:text-muted-foreground">
                  Rémunération par poste : type de paiement par défaut et règles « à la tâche » (événements, montants,
                  activation).
                </p>
              </header>
              <div className="px-5 py-5">
                {user?.isSuperAdmin && token ? (
                  <HrRemunerationSettingsBlock token={token} />
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Cette section est réservée aux super administrateurs (création et modification des règles de
                    paiement).
                  </p>
                )}
              </div>
            </article>
          ) : null}

          {activeSection === 'company' ? (
            <article className={cn(academyCard)}>
              <header className={cn('border-b border-[#E5E7EB] px-5 py-4 dark:border-border')}>
                <p className="min-w-0 text-sm leading-snug text-[#6B7280] dark:text-muted-foreground">
                  Identité légale et coordonnées de votre société (matricule fiscal, adresse, contacts).
                </p>
              </header>
              <div className="px-5 py-5">
                {user?.isSuperAdmin && token ? (
                  <CompanySettingsBlock token={token} />
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Cette section est réservée aux super administrateurs.
                  </p>
                )}
              </div>
            </article>
          ) : null}

          {activeSection === 'integrations' ? (
          <article className={cn(academyCard)}>
            <header className={cn('border-b border-[#E5E7EB] px-5 py-4 dark:border-border')}>
              <p className="min-w-0 text-sm leading-snug text-[#6B7280] dark:text-muted-foreground">
                Configuration des boutiques connectees a l&apos;ERP.
              </p>
            </header>
            <div className="space-y-5 px-5 py-5">
              <>
                  <section
                    className="space-y-2"
                    aria-labelledby="integrations-platform-heading"
                  >
                    <div id="integrations-platform-heading" />
                    <div className="grid gap-2 sm:grid-cols-2 lg:max-w-2xl" role="group" aria-label="Plateformes disponibles">
                      <button
                        type="button"
                        aria-pressed
                        onClick={() => setIntegrationsPlatform('shopify')}
                        className={cn(
                          'flex min-h-11 items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-all duration-200 outline-none focus-visible:ring-2 focus-visible:ring-[#1F2937]/35 focus-visible:ring-offset-2 focus-visible:ring-offset-[#F8F9FA] dark:focus-visible:ring-offset-background sm:gap-3 sm:px-3.5',
                          shopifyStores.length > 0
                            ? 'border-[#86EFAC] bg-[#F0FDF4] shadow-[0_1px_2px_rgba(22,163,74,0.12)] hover:border-[#4ADE80] dark:border-[#166534] dark:bg-[#14532D]/20 dark:hover:bg-[#14532D]/30'
                            : 'border-[#95BF47]/50 bg-gradient-to-b from-[#f4faf6] to-white shadow-sm dark:from-primary/10 dark:to-card dark:border-[#95BF47]/35',
                        )}
                      >
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-[#95BF47]/18 text-[#4a7c2c] dark:bg-[#95BF47]/22 dark:text-[#CBD5E1]">
                          <ShopifyLogo className="size-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-[#1F2937] dark:text-foreground">Shopify</p>
                          <p className="truncate text-[11px] leading-snug text-[#6B7280] dark:text-muted-foreground">
                            <code className="rounded border border-[#E5E7EB] bg-white px-1 py-px font-mono dark:border-border dark:bg-background">
                              *.myshopify.com
                            </code>
                            <span className="text-[#9CA3AF]"> · </span>
                            Connexion sécurisée
                          </p>
                        </div>
                      </button>
                      <div
                        className="flex min-h-11 items-center gap-2.5 rounded-lg border border-dashed border-[#E5E7EB] bg-[#FAFAFA]/60 px-3 py-2 dark:border-border dark:bg-muted/15 sm:px-3.5"
                        aria-hidden
                      >
                        <Store className="size-4 shrink-0 text-[#9CA3AF] dark:text-muted-foreground" aria-hidden />
                        <div className="min-w-0 flex-1">
                          <span className="text-sm font-medium text-[#6B7280] dark:text-muted-foreground">Autres</span>
                          <span className="ml-1.5 text-[11px] text-[#9CA3AF] dark:text-muted-foreground/90">
                            Bientot.
                          </span>
                        </div>
                      </div>
                    </div>
                  </section>

              {integrationsPlatform === 'shopify' ? (
                <section
                  className="space-y-4 rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_2px_rgba(31,41,55,0.04)] sm:p-5 dark:border-border dark:bg-card dark:shadow-none"
                  aria-label="Connexion boutique Shopify"
                >
                  <form onSubmit={handleShopifyConnect} className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <label className="text-[11px] font-medium text-[#1F2937] dark:text-foreground" htmlFor="shopify-domain">
                        Domaine
                      </label>
                      <Input
                        id="shopify-domain"
                        placeholder="ex. ma-boutique.myshopify.com"
                        value={shopDomainDraft}
                        onChange={(e) => setShopDomainDraft(e.target.value)}
                        className="h-10 rounded-lg border-[#E5E7EB] font-mono text-sm dark:border-border"
                        autoComplete="off"
                        required
                      />
                    </div>
                    <Button
                      type="submit"
                      className={cn(academyPrimarySolidButtonClass, 'h-10 shrink-0 px-5 font-medium')}
                      disabled={shopifyBusy || !shopDomainDraft.trim()}
                    >
                      {shopifyBusy ? (
                        <>
                          <Loader2 className="size-4 animate-spin" aria-hidden />
                          Redirection…
                        </>
                      ) : (
                        'Connecter la boutique'
                      )}
                    </Button>
                  </form>
                  {shopifyFeedback ? (
                    <p
                      className={cn('text-sm', shopifyFeedback.type === 'ok' ? 'text-[#2E7D32]' : 'text-destructive')}
                      role={shopifyFeedback.type === 'err' ? 'alert' : 'status'}
                    >
                      {shopifyFeedback.text}
                    </p>
                  ) : null}
                  <div className="space-y-2 border-t border-[#E5E7EB] pt-3.5 dark:border-border">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6B7280] dark:text-muted-foreground">
                      Liées
                    </p>
                    {shopifyLoading ? (
                      <div className="grid gap-2 py-1 sm:grid-cols-3">
                        <SkeletonCard />
                        <SkeletonCard />
                        <SkeletonCard />
                      </div>
                    ) : channelIntegrations.filter((i) => i.type === 'SHOPIFY').length === 0 ? (
                      <p className="rounded-lg border border-dashed border-[#E5E7EB] bg-[#FAFAFA]/80 px-3 py-4 text-center text-xs text-[#6B7280] dark:border-border dark:bg-muted/20 dark:text-muted-foreground">
                        Aucune boutique liée.
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {channelIntegrations
                          .filter((integration) => integration.type === 'SHOPIFY')
                          .map((integration) => {
                            const store = shopifyStores.find(
                              (s) =>
                                s.shopDomain.trim().toLowerCase() ===
                                (integration.shopDomain ?? '').trim().toLowerCase(),
                            )
                            const ff = fulfillmentLabelByIntegrationId(integration.id)
                            return (
                              <li
                                key={integration.id}
                                className="rounded-lg border border-[#95BF47]/45 bg-gradient-to-b from-[#f4faf6] to-white px-3.5 py-3 text-sm shadow-[0_1px_2px_rgba(90,143,58,0.07)] transition-colors hover:border-[#95BF47]/60 hover:from-[#edf7f0] dark:border-[#95BF47]/35 dark:from-primary/10 dark:to-card dark:shadow-none dark:hover:border-[#95BF47]/45 dark:hover:from-primary/15"
                              >
                                <div className="flex items-start justify-between gap-3">
                                  <div className="min-w-0 space-y-1">
                                    <p className="font-medium text-[#1F2937] dark:text-foreground">
                                      {store?.storeName || integration.name}
                                    </p>
                                    <p className="font-mono text-xs text-[#6B7280] dark:text-muted-foreground">
                                      {integration.shopDomain || store?.shopDomain || 'Domaine indisponible'}
                                    </p>
                                    <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
                                      {formatShopifyLastSyncLabelFr(integration.lastSyncAt)}
                                    </p>
                                    <p className="text-xs text-[#1F2937] dark:text-foreground">
                                      Fulfillment: <span className="font-semibold">{ff.label}</span>
                                    </p>
                                    {ff.partner ? (
                                      <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
                                        Partenaire: {ff.partner}
                                      </p>
                                    ) : null}
                                    {ff.confirmation ? (
                                      <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
                                        Confirmation: {ff.confirmation}
                                      </p>
                                    ) : null}
                                  </div>
                                  <div className="flex shrink-0 items-center gap-1">
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      className="rounded-lg"
                                      onClick={() => {
                                        setSelectedFulfillmentChannelIntegrationId(integration.id)
                                        navigateToSection('fulfillment')
                                      }}
                                    >
                                      Configurer
                                      <ChevronRight className="size-3.5" aria-hidden />
                                    </Button>
                                    {store ? (
                                      <Button
                                        type="button"
                                        variant="destructive"
                                        size="sm"
                                        className="shrink-0 rounded-lg"
                                        onClick={() => openDeleteStoreModal(store)}
                                      >
                                        <Trash2 className="size-3.5" aria-hidden />
                                        Supprimer
                                      </Button>
                                    ) : null}
                                  </div>
                                </div>
                              </li>
                            )
                          })}
                      </ul>
                    )}
                  </div>
                </section>
              ) : (
                <div
                  className="flex flex-col items-center rounded-xl border border-dashed border-[#E5E7EB] bg-[#FAFAFA]/50 px-4 py-7 text-center dark:border-border dark:bg-muted/15"
                  role="status"
                >
                  <div className="mb-2 flex size-10 items-center justify-center rounded-full bg-[#E5E7EB]/80 text-[#9CA3AF] dark:bg-muted dark:text-muted-foreground">
                    <Store className="size-5" aria-hidden />
                  </div>
                  <p className="text-sm font-medium text-[#1F2937] dark:text-foreground">Choisir une plateforme</p>
                  <p className="mt-1 max-w-xs text-xs leading-snug text-[#6B7280] dark:text-muted-foreground">
                    Pour afficher la connexion et les boutiques liées.
                  </p>
                </div>
              )}
              </>
            </div>
          </article>
          ) : null}

          {activeSection === 'developer' ? (
          <article className={cn(academyCard)}>
            <header className={cn('flex items-start justify-between gap-3 border-b border-[#E5E7EB] px-5 py-4 dark:border-border')}>
              <p className="min-w-0 flex-1 text-sm leading-snug text-[#6B7280] dark:text-muted-foreground">
                Gestion des cles API et acces a la documentation.
              </p>
              <a
                href={API_DOCS_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-medium text-[#1F2937] transition-colors hover:bg-[#F9FAFB] dark:border-border dark:bg-card dark:text-foreground dark:hover:bg-muted/40"
              >
                Documentation API
                <ExternalLink className="size-3.5" aria-hidden />
              </a>
            </header>
            <div className="space-y-5 px-5 py-5">
              <section
                className="space-y-4 rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_2px_rgba(31,41,55,0.04)] sm:p-5 dark:border-border dark:bg-card dark:shadow-none"
                aria-label="Acces API developpeur"
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#1F2937] dark:text-foreground">
                      Identifiants developpeur
                    </p>
                    <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
                      Gerez jusqu&apos;a {DEVELOPER_KEYS_LIMIT} paires de cles.
                    </p>
                  </div>
                  <Button
                    type="button"
                    className={cn(academyPrimarySolidButtonClass)}
                    onClick={generateDeveloperCredentials}
                    disabled={
                      developerCredentials.length >= DEVELOPER_KEYS_LIMIT ||
                      developerLoading ||
                      developerGenerating
                    }
                  >
                    {developerGenerating ? (
                      <>
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                        Generation…
                      </>
                    ) : (
                      'Generer une cle'
                    )}
                  </Button>
                </div>
                {developerError ? (
                  <p className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#7F1D1D]/20 dark:text-[#FCA5A5]">
                    {developerError}
                  </p>
                ) : null}
                <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
                  {developerCredentials.length}/{DEVELOPER_KEYS_LIMIT} cles generees.
                </p>
                <div className="space-y-3">
                  {developerLoading ? (
                    <div className="space-y-3">
                      {[0, 1].map((idx) => (
                        <div
                          key={`dev-skeleton-${idx}`}
                          className="space-y-3 rounded-lg border border-[#E5E7EB] bg-[#FCFCFD] p-3 dark:border-border dark:bg-muted/20"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <Skeleton className="h-4 w-40 rounded" />
                            <Skeleton className="h-7 w-7 rounded-lg" />
                          </div>
                          <div className="space-y-1.5">
                            <Skeleton className="h-3 w-16 rounded" />
                            <div className="relative">
                              <Skeleton className="h-10 w-full rounded-lg" />
                              <Skeleton className="absolute right-1 top-1/2 h-8 w-12 -translate-y-1/2 rounded-md" />
                            </div>
                          </div>
                          <div className="space-y-1.5">
                            <Skeleton className="h-3 w-20 rounded" />
                            <div className="relative">
                              <Skeleton className="h-10 w-full rounded-lg" />
                              <Skeleton className="absolute right-14 top-1/2 h-8 w-12 -translate-y-1/2 rounded-md" />
                              <Skeleton className="absolute right-1 top-1/2 h-8 w-12 -translate-y-1/2 rounded-md" />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : developerCredentials.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-[#E5E7EB] bg-[#FAFAFA]/80 px-3 py-3 text-xs text-[#6B7280] dark:border-border dark:bg-muted/20 dark:text-muted-foreground">
                      Aucune cle generee pour le moment.
                    </p>
                  ) : (
                    developerCredentials.map((cred) => (
                        <div
                          key={cred.id}
                          className="space-y-3 rounded-lg border border-[#E5E7EB] bg-[#FCFCFD] p-3 dark:border-border dark:bg-muted/20"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-[#1F2937] dark:text-foreground">
                              Cle creee le{' '}
                              {new Date(cred.createdAt).toLocaleString('fr-FR', {
                                day: '2-digit',
                                month: '2-digit',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </p>
                            <Button
                              type="button"
                              variant="destructive"
                              size="icon-sm"
                              className="rounded-lg"
                              aria-label="Supprimer cette cle"
                              disabled={developerDeletingId === cred.id}
                              onClick={() => setPendingDeveloperDeleteId(cred.id)}
                            >
                              {developerDeletingId === cred.id ? (
                                <Loader2 className="size-3.5 animate-spin" aria-hidden />
                              ) : (
                                <Trash2 className="size-3.5" aria-hidden />
                              )}
                            </Button>
                          </div>
                          <div className="space-y-1.5">
                            <p className="text-[11px] font-medium text-[#6B7280] dark:text-muted-foreground">API Key</p>
                            <div className="relative">
                              <Input readOnly value={cred.apiKey} className="h-10 rounded-lg pr-20 font-mono text-sm" />
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="absolute right-1 top-1/2 h-8 -translate-y-1/2 rounded-md px-2 text-xs transition-all duration-200 ease-out hover:scale-[1.02] active:scale-[0.98]"
                                onClick={() => void copyDeveloperValue(`${cred.id}:api`, cred.apiKey)}
                              >
                                {copiedDeveloperField === `${cred.id}:api` ? 'Copied' : 'Copy'}
                              </Button>
                            </div>
                          </div>
                          <div className="space-y-1.5">
                            <p className="text-[11px] font-medium text-[#6B7280] dark:text-muted-foreground">Secret Key</p>
                            <div className="relative">
                              <Input
                                readOnly
                                type={visibleDeveloperSecrets.has(cred.id) ? 'text' : 'password'}
                                value={cred.secretKey}
                                className="h-10 rounded-lg pr-36 font-mono text-sm"
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="absolute right-14 top-1/2 h-8 -translate-y-1/2 rounded-md px-2 text-xs transition-all duration-200 ease-out hover:scale-[1.02] active:scale-[0.98]"
                                onClick={() => toggleDeveloperSecretVisibility(cred.id)}
                              >
                                {visibleDeveloperSecrets.has(cred.id) ? 'Hide' : 'Show'}
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="absolute right-1 top-1/2 h-8 -translate-y-1/2 rounded-md px-2 text-xs transition-all duration-200 ease-out hover:scale-[1.02] active:scale-[0.98]"
                                onClick={() => void copyDeveloperValue(`${cred.id}:secret`, cred.secretKey)}
                              >
                                {copiedDeveloperField === `${cred.id}:secret` ? 'Copied' : 'Copy'}
                              </Button>
                            </div>
                          </div>
                        </div>
                    ))
                  )}
                </div>
              </section>
            </div>
          </article>
          ) : null}

          {activeSection === 'appearance' ? (
          <article className={cn(academyCard)}>
            <header className={cn('border-b border-[#E5E7EB] px-5 py-4 dark:border-border')}>
              <p className="min-w-0 text-sm leading-relaxed text-[#6B7280] dark:text-muted-foreground">
                Personnalisez la lecture de l'interface: police, densite des cartes, largeur du contenu et taille de la sidebar.
              </p>
            </header>
            <div className="grid gap-5 px-5 py-5 sm:grid-cols-2 xl:grid-cols-3">
              <UiPreferenceField
                label="Langue de l’interface"
                icon={Globe}
                value={prefs?.locale ?? 'fr'}
                disabled={prefsLoading || !prefs}
                options={[
                  { value: 'fr', label: 'Français' },
                  { value: 'en', label: 'English' },
                  { value: 'ar', label: 'العربية' },
                ]}
                onValueChange={(locale) => {
                  void updatePrefsField('locale', locale as UserPreferences['locale'])
                }}
              />
              <UiPreferenceField
                label="Fuseau horaire"
                icon={Clock}
                value={prefs?.timezone ?? 'Europe/Paris'}
                disabled={prefsLoading || !prefs}
                options={[
                  { value: 'Europe/Paris', label: 'Europe / Paris' },
                  { value: 'UTC', label: 'UTC' },
                  { value: 'America/New_York', label: 'America / New York' },
                  { value: 'Asia/Tokyo', label: 'Asia / Tokyo' },
                ]}
                onValueChange={(timezone) => {
                  void updatePrefsField('timezone', timezone as UserPreferences['timezone'])
                }}
              />
              <UiPreferenceField
                label="Thème d'affichage"
                icon={Moon}
                value={themeMode}
                options={[
                  { value: 'light', label: 'Clair' },
                  { value: 'dark', label: 'Sombre' },
                ]}
                onValueChange={(mode) => setThemeMode(mode as ThemeMode)}
              />
              <UiPreferenceField
                label="Taille de police"
                icon={Palette}
                value={prefs?.fontScale ?? 'normal'}
                disabled={prefsLoading || !prefs}
                options={[
                  { value: 'small', label: 'Petite' },
                  { value: 'normal', label: 'Normale' },
                  { value: 'large', label: 'Grande' },
                ]}
                onValueChange={(fontScale) => {
                  void updateUiPreferencesField('fontScale', fontScale as UserPreferences['fontScale'])
                }}
              />

              <UiPreferenceField
                label="Taille des cartes"
                icon={Palette}
                value={prefs?.cardDensity ?? 'comfortable'}
                disabled={prefsLoading || !prefs}
                options={[
                  { value: 'compact', label: 'Compactes' },
                  { value: 'comfortable', label: 'Confortables' },
                ]}
                onValueChange={(cardDensity) => {
                  void updateUiPreferencesField(
                    'cardDensity',
                    cardDensity as UserPreferences['cardDensity'],
                  )
                }}
              />

              <UiPreferenceField
                label="Taille de la sidebar"
                icon={Palette}
                value={prefs?.sidebarSize ?? 'normal'}
                disabled={prefsLoading || !prefs}
                options={[
                  { value: 'small', label: 'Étroite' },
                  { value: 'normal', label: 'Normale' },
                  { value: 'wide', label: 'Large' },
                ]}
                onValueChange={(sidebarSize) => {
                  void updateUiPreferencesField('sidebarSize', sidebarSize)
                }}
              />

              <UiPreferenceField
                label="Largeur du layout"
                icon={Palette}
                value={prefs?.contentWidth ?? 'wide'}
                disabled={prefsLoading || !prefs}
                options={[
                  { value: 'compact', label: 'Compact' },
                  { value: 'wide', label: 'Standard' },
                  { value: 'full', label: 'Étendu' },
                ]}
                onValueChange={(contentWidth) => {
                  void updateUiPreferencesField('contentWidth', contentWidth)
                }}
              />
            </div>
          </article>
          ) : null}

        </div>
      </div>
    </div>
  )
}
