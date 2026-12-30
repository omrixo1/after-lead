import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDown, ArrowUp, ChevronDown, Pencil, Plus, Settings2, Trash2 } from 'lucide-react'

import { hasUiPermission } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { LivreurLogo } from '@/components/livreur/LivreurLogo'
import { Button } from '@/components/ui/button'
import {
  getAppsCatalog,
  type AppCatalogItem,
  type CatalogConnectionBadge,
} from '@/lib/apps-api'
import { appLogoBg, appLogoSrc } from '@/lib/apps-logos'
import { livreurName, OWN_LIVREURS_KEY, usableLivreurs } from '@/lib/livreur'
import { formatAppDateTime } from '@/lib/date-format'
import { useI18n } from '@/lib/i18n'
import {
  useConnectionStatesQuery,
  useUnifiedConnectionsQuery,
} from '@/lib/integrations-queries'
import { fetchWarehouses, type WarehouseRow } from '@/lib/inventory-api'
import { fetchBoutiques, type BoutiqueView } from '@/lib/sales-channels-api'
import {
  activateCarrierAccount,
  createAssignmentRule,
  deactivateCarrierAccount,
  deleteAssignmentRule,
  ensureInternalCarrier,
  fetchAssignmentRules,
  fetchCarrierAccounts,
  fetchDeactivatePreview,
  patchShippingSettings,
  reorderAssignmentRules,
  testCarrierConnection,
  updateAssignmentRule,
  type CarrierAccount,
  type CarrierAssignmentRule,
  type CarrierAssignmentRuleInput,
  type DeactivatePreview,
} from '@/lib/shipping-api'
import { TN_GOVERNORATES } from '@/lib/tn-governorates'
import { useInvalidateConfig, useShippingSettingsQuery } from '@/lib/config-queries'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { ConfirmDialog, toast } from '@afterlead/ui'
import { SettingsSection } from '@/pages/settings/settings-ui'
import { isApiDown } from '@/lib/api-reachability'
import { ApiError, NETWORK_ERROR_STATUS } from '@/lib/api'
import { IntegrationStatusPill } from '@/pages/settings/integrations-ui'
import type { ConnectionDisplayStatus } from '@/lib/integration-status'

type CardTone = 'connected' | 'idle' | 'error' | 'expired'

function toneToDisplay(tone: CardTone): ConnectionDisplayStatus {
  if (tone === 'connected') return 'connected'
  if (tone === 'error' || tone === 'expired') return 'action_required'
  return 'disconnected'
}

const DETAIL_BASE = '/app/settings/livraison'
const HIDDEN_KEYS = new Set([
  'youcan',
  'prestashop',
  'google_sheets',
  'tunisia_express',
  'first_delivery',
  'aramex',
  'fulfillment_center',
])

const ANY = '__any__'

type RuleDraft = {
  governorate: string
  delegation: string
  warehouseId: string
  boutiqueId: string
  target: string
  active: boolean
}

function emptyDraft(): RuleDraft {
  return {
    governorate: ANY,
    delegation: '',
    warehouseId: ANY,
    boutiqueId: ANY,
    target: '',
    active: true,
  }
}

function draftFromRule(r: CarrierAssignmentRule, internalId: string): RuleDraft {
  return {
    governorate: r.governorate ?? ANY,
    delegation: r.delegation ?? '',
    warehouseId: r.warehouseId ?? ANY,
    boutiqueId: r.boutiqueId ?? ANY,
    // An old « sans transporteur » rule now means the in-house livreur.
    target: r.targetNone ? internalId : (r.carrierAccountId ?? ''),
    active: r.active,
  }
}

function draftToInput(d: RuleDraft): CarrierAssignmentRuleInput {
  return {
    active: d.active,
    governorate: d.governorate === ANY ? null : d.governorate,
    delegation: d.delegation.trim() || null,
    warehouseId: d.warehouseId === ANY ? null : d.warehouseId,
    boutiqueId: d.boutiqueId === ANY ? null : d.boutiqueId,
    targetNone: false,
    carrierAccountId: d.target,
  }
}

function toneOf(_app: AppCatalogItem, badge: CatalogConnectionBadge | undefined): CardTone {
  if (!badge || badge.count === 0) return 'idle'
  if (badge.state === 'ERROR') return 'error'
  if (badge.state === 'EXPIRED') return 'expired'
  if (badge.state === 'CONNECTED') return 'connected'
  return badge.count > 0 ? 'connected' : 'idle'
}

function isQuietError(err: unknown): boolean {
  if (isApiDown()) return true
  if (err instanceof ApiError) {
    return err.status === NETWORK_ERROR_STATUS || err.status === 502 || err.status === 503
  }
  return false
}

/**
 * Onglet « Livreurs » — qui livre vos commandes : cartes à choisir (défaut obligatoire) + règles en mots simples.
 */
export function ShippingCarriersTab() {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const canManage = hasUiPermission('settings.shipping')
  const statesQ = useConnectionStatesQuery(token, scope)
  const unifiedQ = useUnifiedConnectionsQuery(token, scope)
  const shippingQ = useShippingSettingsQuery(token, scope)
  const invalidateConfig = useInvalidateConfig()

  const [items, setItems] = useState<AppCatalogItem[]>([])
  const [accounts, setAccounts] = useState<CarrierAccount[]>([])
  const [rules, setRules] = useState<CarrierAssignmentRule[]>([])
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([])
  const [boutiques, setBoutiques] = useState<BoutiqueView[]>([])
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [accountsError, setAccountsError] = useState<string | null>(null)
  const [savingDefault, setSavingDefault] = useState<string | null>(null)
  const [moreConditions, setMoreConditions] = useState(false)
  const [draftError, setDraftError] = useState<string | null>(null)
  const [rulesBusy, setRulesBusy] = useState(false)
  const [ruleToDelete, setRuleToDelete] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [draft, setDraft] = useState<RuleDraft>(emptyDraft)
  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [deactivateFor, setDeactivateFor] = useState<CarrierAccount | null>(null)
  const [deactivatePreview, setDeactivatePreview] = useState<DeactivatePreview | null>(null)
  const [replacementId, setReplacementId] = useState('')

  useEffect(() => {
    if (!token) return
    let cancelled = false
    setCatalogLoading(true)
    Promise.all([
      getAppsCatalog(token),
      fetchCarrierAccounts(token),
      fetchAssignmentRules(token),
      fetchWarehouses(token),
      fetchBoutiques(token),
    ])
      .then(([rows, acc, rulesRes, wh, bout]) => {
        if (cancelled) return
        setItems(rows)
        setAccounts(acc.items)
        setRules(rulesRes.items)
        setWarehouses(wh.filter((w) => w.active && !w.archivedAt))
        setBoutiques(bout.items)
        setAccountsError(null)
        setCatalogLoading(false)
      })
      .catch((err: Error) => {
        if (cancelled) return
        if (!isQuietError(err)) setAccountsError(err.message)
        setCatalogLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [token])

  const states = statesQ.data
  const loading = catalogLoading || statesQ.isLoading || shippingQ.isLoading
  const loadError =
    (!isQuietError(accountsError) && accountsError) ||
    (statesQ.error && !isQuietError(statesQ.error)
      ? statesQ.error instanceof Error
        ? statesQ.error.message
        : t('common.error')
      : null)

  const activeApps = useMemo(() => {
    return items.filter((app) => {
      if (HIDDEN_KEYS.has(app.key)) return false
      if (app.comingSoon) return false
      if (app.section !== 'fulfillment' && app.category !== 'carrier' && app.category !== 'fulfillment') {
        return false
      }
      return true
    })
  }, [items])

  const carriers = activeApps.filter((app) => (app.group ?? 'carrier') === 'carrier')
  const centers = activeApps.filter((app) => app.group === 'center')
  const internal = activeApps.filter((app) => app.group === 'internal')

  const usedByByProvider = useMemo(() => {
    const map = new Map<string, Array<{ kind: string; label: string }>>()
    for (const row of unifiedQ.data ?? []) {
      const prev = map.get(row.provider) ?? []
      map.set(row.provider, [...prev, ...row.usedBy])
    }
    return map
  }, [unifiedQ.data])

  const usable = useMemo(() => usableLivreurs(accounts), [accounts])
  const ownAccount = accounts.find((a) => a.carrierKey === OWN_LIVREURS_KEY) ?? null
  const internalAccount = usable.find((a) => a.carrierKey === OWN_LIVREURS_KEY) ?? null
  const defaultId = usable.find((a) => a.isDefault)?.id ?? shippingQ.data?.defaultCarrierAccountId ?? null

  async function reloadAccounts() {
    if (!token) return
    const acc = await fetchCarrierAccounts(token)
    setAccounts(acc.items)
    if (scope) await invalidateConfig(scope)
  }

  async function activateLivreur(account: CarrierAccount | null) {
    if (!token || !canManage) return
    setTogglingId(account?.id ?? 'own')
    try {
      if (!account || account.carrierKey === OWN_LIVREURS_KEY) {
        if (account) await activateCarrierAccount(token, account.id)
        else await ensureInternalCarrier(token)
      } else {
        await activateCarrierAccount(token, account.id)
      }
      await reloadAccounts()
      toast.success(t('livreur.activate.ok', { name: account ? livreurName(account, t) : t('livreur.own') }))
    } catch (err) {
      if (!isQuietError(err)) toast.error(err instanceof Error && err.message ? err.message : t('livreur.error'))
    } finally {
      setTogglingId(null)
    }
  }

  async function beginDeactivate(account: CarrierAccount) {
    if (!token || !canManage) return
    setTogglingId(account.id)
    try {
      const preview = await fetchDeactivatePreview(token, account.id)
      setDeactivatePreview(preview)
      setReplacementId(preview.replacements[0]?.id ?? '__none__')
      setDeactivateFor(account)
    } catch (err) {
      if (!isQuietError(err)) toast.error(err instanceof Error && err.message ? err.message : t('livreur.error'))
    } finally {
      setTogglingId(null)
    }
  }

  async function confirmDeactivate() {
    if (!token || !deactivateFor) return
    const needs = Boolean(deactivatePreview?.needsReplacement)
    if (needs && replacementId === '') return
    setTogglingId(deactivateFor.id)
    try {
      await deactivateCarrierAccount(
        token,
        deactivateFor.id,
        needs ? { replacementAccountId: replacementId === '__none__' ? null : replacementId } : {},
      )
      await reloadAccounts()
      toast.success(t('livreur.deactivate.ok', { name: livreurName(deactivateFor, t) }))
      setDeactivateFor(null)
      setDeactivatePreview(null)
    } catch (err) {
      if (!isQuietError(err)) toast.error(err instanceof Error && err.message ? err.message : t('livreur.error'))
    } finally {
      setTogglingId(null)
    }
  }

  async function setDefaultCarrier(account: CarrierAccount) {
    if (!token || !canManage || account.id === defaultId) return
    setSavingDefault(account.id)
    try {
      await patchShippingSettings(token, { defaultCarrierAccountId: account.id })
      setAccounts((prev) => prev.map((a) => ({ ...a, isDefault: a.id === account.id })))
      toast.success(t('livreur.defaultChanged', { name: livreurName(account, t) }))
      if (scope) await invalidateConfig(scope)
    } catch (err) {
      if (!isQuietError(err)) toast.error(err instanceof Error && err.message ? err.message : t('livreur.defaultError'))
    } finally {
      setSavingDefault(null)
    }
  }

  function beginCreate() {
    setCreating(true)
    setEditingId(null)
    setDraft(emptyDraft())
    setMoreConditions(false)
    setDraftError(null)
  }

  function beginEdit(rule: CarrierAssignmentRule) {
    setCreating(false)
    setEditingId(rule.id)
    const next = draftFromRule(rule, internalAccount?.id ?? '')
    setDraft(next)
    setMoreConditions(next.warehouseId !== ANY || next.boutiqueId !== ANY)
    setDraftError(null)
  }

  function cancelEdit() {
    setCreating(false)
    setEditingId(null)
    setDraft(emptyDraft())
    setDraftError(null)
  }

  async function saveDraft() {
    if (!token || !canManage) return
    if (!draft.target) {
      setDraftError(t('livreur.rules.form.noTarget'))
      return
    }
    if (draft.governorate === ANY && !draft.delegation.trim() && draft.warehouseId === ANY && draft.boutiqueId === ANY) {
      setDraftError(t('livreur.rules.form.needCondition'))
      return
    }
    setDraftError(null)
    setRulesBusy(true)
    try {
      const body = draftToInput(draft)
      if (creating) {
        const created = await createAssignmentRule(token, body)
        setRules((prev) => [...prev, created].sort((a, b) => a.priority - b.priority))
      } else if (editingId) {
        const updated = await updateAssignmentRule(token, editingId, body)
        setRules((prev) =>
          prev.map((r) => (r.id === updated.id ? updated : r)).sort((a, b) => a.priority - b.priority),
        )
      }
      cancelEdit()
    } catch (err) {
      if (!isQuietError(err)) {
        setAccountsError(err instanceof Error ? err.message : t('common.error'))
      }
    } finally {
      setRulesBusy(false)
    }
  }

  async function removeRule(id: string) {
    if (!token || !canManage) return
    setRulesBusy(true)
    try {
      await deleteAssignmentRule(token, id)
      setRules((prev) => prev.filter((r) => r.id !== id))
      if (editingId === id) cancelEdit()
    } catch (err) {
      if (!isQuietError(err)) {
        setAccountsError(err instanceof Error ? err.message : t('common.error'))
      }
    } finally {
      setRulesBusy(false)
    }
  }

  async function moveRule(id: string, dir: -1 | 1) {
    if (!token || !canManage) return
    const idx = rules.findIndex((r) => r.id === id)
    const next = idx + dir
    if (idx < 0 || next < 0 || next >= rules.length) return
    const ordered = [...rules]
    const [row] = ordered.splice(idx, 1)
    ordered.splice(next, 0, row!)
    setRulesBusy(true)
    try {
      const res = await reorderAssignmentRules(
        token,
        ordered.map((r) => r.id),
      )
      setRules(res.items)
    } catch (err) {
      if (!isQuietError(err)) {
        setAccountsError(err instanceof Error ? err.message : t('common.error'))
      }
    } finally {
      setRulesBusy(false)
    }
  }

  function usageLines(app: AppCatalogItem, badge: CatalogConnectionBadge | undefined): string[] {
    const lines: string[] = []
    const used = usedByByProvider.get(app.key) ?? []
    for (const u of used) {
      if (u.kind === 'default_carrier') lines.push(t('settings.integrations.usedBy.default_carrier'))
      else if (u.kind === 'warehouse') {
        lines.push(`${t('settings.integrations.usedBy.warehouse')} : ${u.label}`)
      } else if (u.kind === 'service_mode') {
        if (u.label === 'DELIVERY_ONLY') lines.push(t('shippingUi.app.modeDelivery'))
      } else if (u.kind === 'fulfillment') {
        lines.push(`${t('settings.integrations.usedBy.fulfillment')} : ${u.label}`)
      } else if (u.label) lines.push(u.label)
    }
    const acc = accounts.filter((a) => a.carrierKey === app.key && a.active)
    if (acc.some((a) => a.isDefault || a.id === defaultId)) {
      if (!lines.some((l) => l === t('settings.integrations.usedBy.default_carrier'))) {
        lines.unshift(t('settings.integrations.usedBy.default_carrier'))
      }
    }
    if (badge?.lastSyncAt) {
      lines.push(
        t('settings.shipping.carriers.lastSync', {
          when: formatAppDateTime(badge.lastSyncAt),
        }),
      )
    }
    return [...new Set(lines)]
  }

  function renderCard(app: AppCatalogItem) {
    const badge = states?.[app.key]
    const cardTone = toneOf(app, badge)
    const logo = appLogoSrc(app.key, app.logo)
    const logoBg = appLogoBg(app.key)
    const connected = cardTone === 'connected' || cardTone === 'error' || cardTone === 'expired'
    const cta = connected
      ? t('settings.shipping.carriers.configure')
      : t('apps.connect')
    const href = `${DETAIL_BASE}/${app.key}`
    const usage = usageLines(app, badge)

    return (
      <div
        key={app.key}
        className="flex h-full flex-col overflow-hidden rounded-2xl border border-neutral-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:border-neutral-800 dark:bg-neutral-800 dark:shadow-none"
      >
        <div className="flex items-start justify-between gap-3">
          <span
            style={app.key === 'shipper' ? { backgroundColor: '#7ddb40' } : undefined}
            className={cn(
              'inline-flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-black/5 dark:border-white/10',
              app.key === 'shipper' ? '' : cn('p-2.5', logoBg, 'dark:bg-neutral-900'),
            )}
          >
            <img src={logo} alt="" className="size-full object-contain" loading="lazy" />
          </span>
          <IntegrationStatusPill
            status={toneToDisplay(cardTone)}
            reason={cardTone === 'expired' ? 'token_expired' : cardTone === 'error' ? 'sync_error' : null}
          />
        </div>
        <div className="mt-4 min-w-0 flex-1">
          <h3 className="truncate text-heading-lg leading-5 tracking-tight text-neutral-900 dark:text-neutral-100">
            {app.displayName}
          </h3>
          {usage.length ? (
            <ul className="mt-2 space-y-0.5 text-[12.5px] leading-[18px] text-neutral-500 dark:text-neutral-400">
              {usage.map((line) => (
                <li key={line} className="truncate">
                  {line}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-[12.5px] text-neutral-500 dark:text-neutral-400">
              {app.description}
            </p>
          )}
        </div>
        <Button asChild size="sm" className="mt-4 w-full">
          <Link to={href}>{cta}</Link>
        </Button>
      </div>
    )
  }

  function ruleSummary(r: CarrierAssignmentRule): string {
    const conds: string[] = []
    if (r.governorate) conds.push(t('livreur.rules.cond.gov', { value: r.governorate }))
    if (r.delegation) conds.push(t('livreur.rules.cond.delegation', { value: r.delegation }))
    if (r.warehouseName) conds.push(t('livreur.rules.cond.warehouse', { value: r.warehouseName }))
    if (r.boutiqueName) conds.push(t('livreur.rules.cond.brand', { value: r.boutiqueName }))
    const target = r.targetNone ? t('livreur.own') : (r.carrierAccountName ?? '—')
    return t('livreur.rules.summary', {
      conditions: conds.length ? conds.join(t('livreur.rules.and')) : t('settings.shipping.carriers.rulesAny'),
      target,
    })
  }

  const fieldCls =
    'h-9 w-full rounded-lg border border-neutral-300 bg-surface-2 px-2.5 text-body-md dark:border-white/15'

  function renderRuleForm() {
    return (
      <div className="space-y-3 rounded-xl border border-neutral-200 bg-white p-3.5 dark:border-neutral-800 dark:bg-neutral-950">
        <div className="grid gap-2.5 sm:grid-cols-2">
          <label className="space-y-1 text-label-sm">
            <span className="font-medium text-neutral-600 dark:text-neutral-300">{t('livreur.rules.form.gov')}</span>
            <select
              className={fieldCls}
              value={draft.governorate}
              disabled={rulesBusy}
              onChange={(e) => setDraft((d) => ({ ...d, governorate: e.target.value }))}
            >
              <option value={ANY}>{t('livreur.rules.form.pick')}</option>
              {TN_GOVERNORATES.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-label-sm">
            <span className="font-medium text-neutral-600 dark:text-neutral-300">{t('livreur.rules.form.target')}</span>
            <select
              className={fieldCls}
              value={draft.target}
              disabled={rulesBusy}
              onChange={(e) => setDraft((d) => ({ ...d, target: e.target.value }))}
            >
              <option value="">{t('livreur.rules.form.pick')}</option>
              {usable.map((a) => (
                <option key={a.id} value={a.id}>
                  {livreurName(a, t) || a.displayName}
                  {a.warehouseName ? ` · ${a.warehouseName}` : ''}
                </option>
              ))}
            </select>
          </label>
          {moreConditions ? (
            <>
              <label className="space-y-1 text-label-sm">
                <span className="font-medium text-neutral-600 dark:text-neutral-300">
                  {t('livreur.rules.form.delegation')}
                </span>
                <input
                  className={fieldCls}
                  value={draft.delegation}
                  disabled={rulesBusy}
                  onChange={(e) => setDraft((d) => ({ ...d, delegation: e.target.value }))}
                />
              </label>
              <label className="space-y-1 text-label-sm">
                <span className="font-medium text-neutral-600 dark:text-neutral-300">
                  {t('settings.shipping.carriers.rulesWarehouse')}
                </span>
                <select
                  className={fieldCls}
                  value={draft.warehouseId}
                  disabled={rulesBusy}
                  onChange={(e) => setDraft((d) => ({ ...d, warehouseId: e.target.value }))}
                >
                  <option value={ANY}>{t('settings.shipping.carriers.rulesAny')}</option>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-label-sm">
                <span className="font-medium text-neutral-600 dark:text-neutral-300">
                  {t('settings.shipping.carriers.rulesBrand')}
                </span>
                <select
                  className={fieldCls}
                  value={draft.boutiqueId}
                  disabled={rulesBusy}
                  onChange={(e) => setDraft((d) => ({ ...d, boutiqueId: e.target.value }))}
                >
                  <option value={ANY}>{t('settings.shipping.carriers.rulesAny')}</option>
                  {boutiques.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
            </>
          ) : null}
        </div>
        <button
          type="button"
          className="inline-flex items-center gap-1 text-button text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
          onClick={() => setMoreConditions((v) => !v)}
        >
          <ChevronDown className={cn('size-3.5 transition-transform', moreConditions && 'rotate-180')} />
          {moreConditions ? t('livreur.rules.form.less') : t('livreur.rules.form.more')}
        </button>
        {draftError ? (
          <p role="alert" className="text-button text-red-700 dark:text-red-300">
            {draftError}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={rulesBusy} onClick={() => void saveDraft()}>
            {t('settings.shipping.carriers.rulesSave')}
          </Button>
          <Button size="sm" variant="outline" disabled={rulesBusy} onClick={cancelEdit}>
            {t('settings.shipping.carriers.rulesCancel')}
          </Button>
        </div>
      </div>
    )
  }

  /** « Qui livre vos commandes ? » cards: connected livreurs + « Mes propres livreurs » are selectable; the others offer « Connecter ». */
  function renderLivreurCards() {
    const listedExternal = accounts.filter(
      (a) =>
        a.carrierKey !== OWN_LIVREURS_KEY &&
        (a.hasCredentials || a.carrierKey === 'test' || a.testMode === true),
    )
    const connectedKeys = new Set(listedExternal.filter((a) => a.active).map((a) => a.carrierKey))
    const own = ownAccount
    const toConnect = carriers.filter((app) => !connectedKeys.has(app.key) && !listedExternal.some((a) => a.carrierKey === app.key))
    const cards: Array<CarrierAccount | { virtualOwn: true }> = [
      ...listedExternal,
      own ?? { virtualOwn: true },
    ]
    return (
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" role="radiogroup" aria-label={t('livreur.settings.title')}>
        {cards.map((entry) => {
          const virtualOwn = 'virtualOwn' in entry
          const a = virtualOwn ? null : entry
          const isOwn = virtualOwn || a?.carrierKey === OWN_LIVREURS_KEY
          const isTest = a?.carrierKey === 'test' || a?.testMode === true
          const active = Boolean(a?.active)
          const selected = Boolean(a && a.id === defaultId && active)
          const name = a ? livreurName(a, t) || a.displayName : t('livreur.own')
          const configureHref = isOwn ? '/app/settings/livraison?tab=options' : `${DETAIL_BASE}/${a!.carrierKey}`
          return (
            <div
              key={a?.id ?? 'own-virtual'}
              role={active ? 'radio' : 'group'}
              aria-checked={active ? selected : undefined}
              aria-label={active ? t('livreur.settings.pick', { name }) : name}
              tabIndex={canManage && active ? 0 : -1}
              onClick={() => {
                if (a && active) void setDefaultCarrier(a)
              }}
              onKeyDown={(e) => {
                if (!a || !active) return
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  void setDefaultCarrier(a)
                }
              }}
              className={cn(
                'flex min-h-[132px] flex-col rounded-2xl border-2 bg-white p-4 text-start transition-colors dark:bg-neutral-800',
                active && 'cursor-pointer',
                selected
                  ? 'border-primary bg-orange-50/60 dark:border-primary dark:bg-primary/10'
                  : 'border-neutral-200 hover:border-neutral-300 dark:border-neutral-700 dark:hover:border-neutral-500',
                (!canManage || savingDefault) && 'opacity-80',
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <LivreurLogo carrierKey={a?.carrierKey ?? OWN_LIVREURS_KEY} size="lg" />
                <span className="flex flex-wrap items-center justify-end gap-1">
                  {isTest ? (
                    <span className="rounded-full bg-sky-50 px-2 py-0.5 text-body-xs text-sky-700 dark:bg-sky-500/10 dark:text-sky-300">
                      {t('livreur.badge.test')}
                    </span>
                  ) : null}
                  {a?.carrierKey === 'intigo' && a.intigoEnvironment === 'staging' ? (
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-body-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                      {t('settings.integrations.intigo.stagingChip')}
                    </span>
                  ) : null}
                  {selected ? (
                    <span className="rounded-full bg-primary px-2 py-0.5 text-badge text-primary-foreground">
                      {t('livreur.badge.default')}
                    </span>
                  ) : active ? (
                    <IntegrationStatusPill status="connected" />
                  ) : (
                    <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-body-xs text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300">
                      {t('livreur.inactive')}
                    </span>
                  )}
                </span>
              </div>
              <h3 className="mt-3 truncate text-heading-lg leading-5 text-neutral-900 dark:text-neutral-100">
                {name}
              </h3>
              <p className="mt-0.5 min-h-[18px] truncate text-[12.5px] text-neutral-500 dark:text-neutral-400">
                {isOwn ? t('livreur.own.desc') : (a?.warehouseName ?? '')}
              </p>
              <div className="mt-auto flex flex-col gap-1.5 pt-2">
                {!isOwn && a?.credentialsStatus === 'refused' ? (
                  <span className="rounded-full bg-red-50 px-2 py-0.5 text-body-xs text-red-700 dark:bg-red-500/10 dark:text-red-300">
                    {t('settings.shipping.carriers.keyRefused')}
                  </span>
                ) : !isOwn && a?.credentialsStatus === 'untested' && a.hasCredentials ? (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-body-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                    {t('settings.shipping.carriers.keyUntested')}
                  </span>
                ) : !isOwn && a?.credentialsStatus === 'ok' ? (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-body-xs text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
                    {t('settings.shipping.carriers.keyOk')}
                  </span>
                ) : null}
                <div className="flex items-center justify-between gap-2">
                  {selected ? <IntegrationStatusPill status="connected" /> : <span />}
                  <span className="flex items-center gap-2">
                    {canManage ? (
                      active && a ? (
                        <button
                          type="button"
                          className="text-body-sm text-neutral-500 underline-offset-2 hover:text-neutral-900 hover:underline dark:hover:text-neutral-100"
                          disabled={togglingId === a.id}
                          onClick={(e) => {
                            e.stopPropagation()
                            void beginDeactivate(a)
                          }}
                        >
                          {t('livreur.deactivate')}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="text-body-sm text-neutral-500 underline-offset-2 hover:text-neutral-900 hover:underline dark:hover:text-neutral-100"
                          disabled={togglingId === (a?.id ?? 'own')}
                          onClick={(e) => {
                            e.stopPropagation()
                            void activateLivreur(a)
                          }}
                        >
                          {t('livreur.activate')}
                        </button>
                      )
                    ) : null}
                    {!isOwn && a?.hasCredentials && canManage && active ? (
                      <button
                        type="button"
                        className="text-body-sm text-neutral-500 underline-offset-2 hover:text-neutral-900 hover:underline dark:hover:text-neutral-100"
                        onClick={(e) => {
                          e.stopPropagation()
                          void (async () => {
                            try {
                              await testCarrierConnection(token!, a.id)
                              toast.success(t('settings.shipping.carriers.testOk'))
                            } catch (err) {
                              toast.error(
                                err instanceof ApiError
                                  ? err.message
                                  : t('settings.shipping.carriers.testFail'),
                              )
                            }
                            try {
                              const acc = await fetchCarrierAccounts(token!)
                              setAccounts(acc.items)
                            } catch {
                              /* keep previous cards */
                            }
                            if (scope) void invalidateConfig(scope)
                          })()
                        }}
                      >
                        {t('settings.shipping.carriers.testConnection')}
                      </button>
                    ) : null}
                    {a ? (
                      <Link
                        to={configureHref}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 text-body-sm text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100"
                      >
                        <Settings2 className="size-3.5" />
                        {t('settings.shipping.carriers.configure')}
                      </Link>
                    ) : null}
                  </span>
                </div>
              </div>
            </div>
          )
        })}
        {toConnect.map((app) => (
          <div
            key={app.key}
            className="flex min-h-[132px] flex-col rounded-2xl border-2 border-dashed border-neutral-200 bg-neutral-50/60 p-4 dark:border-neutral-700 dark:bg-neutral-900/30"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="opacity-70">
                <LivreurLogo carrierKey={app.key} size="lg" />
              </span>
              <IntegrationStatusPill status="disconnected" />
            </div>
            <h3 className="mt-3 truncate text-heading-lg leading-5 text-neutral-700 dark:text-neutral-200">
              {app.displayName}
            </h3>
            <Button asChild size="sm" variant="outline" className="mt-auto self-start">
              <Link to={`${DETAIL_BASE}/${app.key}`}>
                {t('livreur.connect')}
              </Link>
            </Button>
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-8">
      {loadError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-body-md text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {loadError}
        </div>
      ) : null}

      <SettingsSection span="2" title={t('livreur.settings.title')} tip={t('livreur.settings.hint')}>
        {loading ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label={t('common.loading')}>
            {Array.from({ length: 3 }, (_, i) => (
              <div
                key={i}
                className="h-[156px] animate-pulse rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-800"
              />
            ))}
          </div>
        ) : (
          renderLivreurCards()
        )}

        <div className="rounded-2xl border border-neutral-200 bg-neutral-50/80 p-4 dark:border-neutral-800 dark:bg-neutral-900/40">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-body-md text-neutral-800 dark:text-neutral-100">
                {t('livreur.rules.title')}
              </p>
              <p className="text-details text-neutral-500">{t('livreur.rules.hint')}</p>
            </div>
            {canManage && !creating && !editingId ? (
              <Button size="sm" variant="outline" disabled={rulesBusy || loading} onClick={beginCreate}>
                <Plus className="size-3.5" />
                {t('livreur.rules.add')}
              </Button>
            ) : null}
          </div>
          {loading ? (
            <div className="space-y-2" aria-busy="true" aria-label={t('common.loading')}>
              {[0, 1].map((i) => (
                <div
                  key={i}
                  className="h-12 animate-pulse rounded-lg border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-950"
                />
              ))}
            </div>
          ) : (
            <>
              {creating ? renderRuleForm() : null}
              {rules.length === 0 && !creating ? (
                <p className="text-[12.5px] text-neutral-500">{t('livreur.rules.empty')}</p>
              ) : (
                <ul className="space-y-1.5">
                  {rules.map((r, i) => (
                    <li key={r.id} className="space-y-2">
                      {editingId === r.id ? (
                        renderRuleForm()
                      ) : (
                        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-body-md dark:border-neutral-800 dark:bg-neutral-950">
                          <span
                            className={cn(
                              'min-w-0 flex-1 text-neutral-800 dark:text-neutral-100',
                              !r.active && 'opacity-50 line-through',
                            )}
                          >
                            {ruleSummary(r)}
                          </span>
                          {canManage ? (
                            <div className="flex items-center gap-1">
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-8 w-8 p-0"
                                disabled={rulesBusy || i === 0}
                                aria-label={t('settings.shipping.carriers.rulesMoveUp')}
                                onClick={() => void moveRule(r.id, -1)}
                              >
                                <ArrowUp className="size-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-8 w-8 p-0"
                                disabled={rulesBusy || i === rules.length - 1}
                                aria-label={t('settings.shipping.carriers.rulesMoveDown')}
                                onClick={() => void moveRule(r.id, 1)}
                              >
                                <ArrowDown className="size-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-8 w-8 p-0"
                                disabled={rulesBusy}
                                aria-label={t('settings.shipping.carriers.rulesEdit')}
                                onClick={() => beginEdit(r)}
                              >
                                <Pencil className="size-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-8 w-8 p-0 text-red-600"
                                disabled={rulesBusy}
                                aria-label={t('settings.shipping.carriers.rulesDelete')}
                                onClick={() => setRuleToDelete(r.id)}
                              >
                                <Trash2 className="size-3.5" />
                              </Button>
                            </div>
                          ) : null}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </SettingsSection>

      {!loading && (centers.length > 0 || internal.length > 0) ? (
        <div className="space-y-8">
          {centers.length > 0 ? (
            <CatalogGroup title={t('apps.group.centers')} count={centers.length}>
              {centers.map(renderCard)}
            </CatalogGroup>
          ) : null}
          {internal.length > 0 ? (
            <CatalogGroup title={t('apps.group.internal')} count={internal.length}>
              {internal.map(renderCard)}
            </CatalogGroup>
          ) : null}
        </div>
      ) : null}
      <ConfirmDialog
        open={deactivateFor != null}
        onOpenChange={(open) => {
          if (!open) {
            setDeactivateFor(null)
            setDeactivatePreview(null)
          }
        }}
        title={t('livreur.deactivate.title', { name: deactivateFor ? livreurName(deactivateFor, t) : '' })}
        description={t('livreur.deactivate.desc')}
        confirmLabel={t('livreur.deactivate.confirm')}
        cancelLabel={t('common.cancel')}
        destructive
        loading={Boolean(togglingId)}
        onConfirm={() => void confirmDeactivate()}
      >
        {deactivatePreview?.needsReplacement ? (
          <label className="mt-3 block space-y-1 text-label-sm">
            <span className="font-medium text-neutral-600 dark:text-neutral-300">{t('livreur.deactivate.replace')}</span>
            <select
              className="h-9 w-full rounded-lg border border-neutral-300 bg-surface-2 px-2.5 text-body-md dark:border-white/15"
              value={replacementId}
              onChange={(e) => setReplacementId(e.target.value)}
            >
              {(deactivatePreview.replacements ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.carrierKey === OWN_LIVREURS_KEY ? t('livreur.own') : c.name}
                </option>
              ))}
              <option value="__none__">{t('livreur.deactivate.none')}</option>
            </select>
          </label>
        ) : null}
      </ConfirmDialog>
      <ConfirmDialog
        open={ruleToDelete != null}
        onOpenChange={(open) => !open && setRuleToDelete(null)}
        title={t('settings.shipping.carriers.rulesDeleteTitle')}
        description={t('settings.shipping.carriers.rulesDeleteDesc')}
        confirmLabel={t('settings.shipping.carriers.rulesDelete')}
        cancelLabel={t('common.cancel')}
        destructive
        loading={rulesBusy}
        onConfirm={() => {
          if (!ruleToDelete) return
          void removeRule(ruleToDelete).finally(() => setRuleToDelete(null))
        }}
      />
    </div>
  )
}

function CatalogGroup({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <div>
      <h3 className="mb-2 text-th uppercase tracking-wide text-neutral-500">
        {title} <span className="normal-case tracking-normal text-neutral-400">{count}</span>
      </h3>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{children}</div>
    </div>
  )
}

