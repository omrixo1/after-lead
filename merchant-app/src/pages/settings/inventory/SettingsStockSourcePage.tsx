import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeftRight, ArrowRight, Check, ShoppingBag } from 'lucide-react'

import { Button } from '@afterlead/ui'
import { AfterLeadLogo } from '@/components/layout/after-lead-logo'
import { Dialog } from '@/components/ui/dialog'
import { currentAppDateLocale } from '@/lib/date-format'
import { useI18n } from '@/lib/i18n'
import { switchStockSource, type WarehouseSelectionMode } from '@/lib/inventory-api'
import { fetchOrderSources } from '@/lib/orders-api'
import { cn } from '@/lib/utils'
import { InventorySettingsShell } from '@/pages/settings/inventory/InventorySettingsShell'
import { useInventorySettingsForm } from '@/pages/settings/inventory/use-inventory-settings-form'
import {
  SettingsChoiceCard,
  SettingsField,
  SettingsModalBody,
  SettingsModalContent,
  SettingsModalFooter,
  SettingsModalHeader,
  SettingsSection,
  SettingsSoonPill,
  SettingsToggleRow,
  sx,
} from '@/pages/settings/settings-ui'

type StoreConnection = { id: string; name: string; provider: string; externalAccountId?: string }

const WAREHOUSE_MODES: WarehouseSelectionMode[] = ['DEFAULT', 'PRIORITY', 'PROXIMITY']

const linkButtonClass =
  'inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3.5 text-[13px] font-medium text-neutral-800 hover:bg-neutral-100 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800'

/** Inventory & WMS → Stock source: After Lead vs store, warehouse choice, unmapped products. */
export function SettingsStockSourcePage() {
  const { t } = useI18n()
  const form = useInventorySettingsForm()
  const { token, user, canManage, settings, saving, setSaving, setError, applySettings, patchDraft } = form
  const { showSuccess, showError } = form.toast

  const [connections, setConnections] = useState<StoreConnection[]>([])
  const [switchOpen, setSwitchOpen] = useState(false)
  const [pendingMode, setPendingMode] = useState<'AFTER_LEAD' | 'CHANNEL' | null>(null)
  const [pickedMasterId, setPickedMasterId] = useState('')
  const [afterLeadSeed, setAfterLeadSeed] = useState<'copy' | 'zero'>('copy')

  useEffect(() => {
    if (!token) return
    let cancelled = false
    fetchOrderSources(token)
      .catch(() => ({ connections: [] as StoreConnection[] }))
      .then((sources) => {
        if (cancelled) return
        setConnections(
          (sources.connections ?? [])
            .filter((c) => c.provider === 'shopify' || c.provider === 'woocommerce')
            .map((c) => ({
              id: c.id,
              name: c.name,
              provider: c.provider,
              externalAccountId: c.externalAccountId,
            })),
        )
      })
    return () => {
      cancelled = true
    }
  }, [token])

  const masterId = pickedMasterId || settings?.masterConnectionId || connections[0]?.id || ''

  const storeName = useMemo(
    () =>
      connections.find((c) => c.id === masterId)?.name ??
      settings?.masterConnection?.name ??
      t('settings.inv.source.theStore'),
    [connections, masterId, settings, t],
  )

  const modeSummary = useMemo(() => {
    if (!settings) return null
    const mode = settings.stockSourceMode === 'CHANNEL' ? storeName : t('settings.inv.source.afterLeadTitle')
    if (!settings.lastSourceSwitchAt) return t('settings.inv.source.current', { mode })
    const date = new Date(settings.lastSourceSwitchAt).toLocaleDateString(currentAppDateLocale(), {
      day: 'numeric',
      month: 'short',
    })
    const who =
      settings.lastSourceSwitchByUserId && user?.id === settings.lastSourceSwitchByUserId
        ? user.fullName || user.email || t('settings.inv.source.you')
        : settings.lastSourceSwitchByUserId
          ? t('settings.inv.source.aUser')
          : null
    return who
      ? t('settings.inv.source.currentSinceBy', { mode, date, who })
      : t('settings.inv.source.currentSince', { mode, date })
  }, [settings, storeName, user, t])

  function requestSwitch(mode: 'AFTER_LEAD' | 'CHANNEL') {
    if (!canManage || !settings) return
    if (mode === settings.stockSourceMode && mode === 'AFTER_LEAD') return
    setPendingMode(mode)
    setSwitchOpen(true)
  }

  async function confirmSwitch() {
    if (!token || !pendingMode) return
    setSaving(true)
    setError(null)
    try {
      const res = await switchStockSource(token, {
        toMode: pendingMode,
        masterConnectionId: pendingMode === 'CHANNEL' ? masterId : undefined,
        afterLeadSeed: pendingMode === 'AFTER_LEAD' ? afterLeadSeed : undefined,
      })
      applySettings(res.settings)
      setSwitchOpen(false)
      setPendingMode(null)
      showSuccess(
        res.reservedWarnings?.length
          ? t('settings.inv.switch.doneWarnings', { n: res.reservedWarnings.length })
          : t('settings.inv.switch.done'),
      )
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('settings.inv.switch.failed')
      setError(msg)
      showError(msg)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <InventorySettingsShell form={form} skeleton="inventory" sections={3}>
        {({ settings: s, draft }) => (
          <>
            <SettingsSection title={t('settings.inv.source.title')} description={t('settings.inv.source.desc')}>
              <div className="grid auto-rows-fr gap-3 sm:grid-cols-2">
                <SourceCard
                  selected={s.stockSourceMode === 'AFTER_LEAD'}
                  disabled={!canManage || saving}
                  recommended
                  icon={<AfterLeadLogo markOnly className="h-5 w-auto" />}
                  title={t('settings.inv.source.afterLeadTitle')}
                  description={t('settings.inv.source.afterLeadDesc')}
                  onSelect={() => requestSwitch('AFTER_LEAD')}
                />
                <SourceCard
                  selected={s.stockSourceMode === 'CHANNEL'}
                  disabled={!canManage || saving || !connections.length}
                  icon={<ShoppingBag className="size-5 text-lime-600" strokeWidth={1.75} />}
                  title={t('settings.inv.source.shopTitle')}
                  description={t('settings.inv.source.shopDesc')}
                  onSelect={() => requestSwitch('CHANNEL')}
                >
                  {s.stockSourceMode === 'CHANNEL' ? (
                    <div
                      className="mt-auto space-y-2.5 border-t border-neutral-200 pt-3 dark:border-neutral-700"
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      <label className="block">
                        <span className={sx.label}>{t('settings.inv.source.masterStore')}</span>
                        <select
                          className={cn(sx.control, 'mt-1.5')}
                          disabled={!canManage}
                          value={s.masterConnectionId ?? masterId}
                          onChange={(e) => {
                            setPickedMasterId(e.target.value)
                            if (canManage && e.target.value !== s.masterConnectionId) {
                              requestSwitch('CHANNEL')
                            }
                          }}
                        >
                          {connections.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                              {c.externalAccountId ? ` · ${c.externalAccountId}` : ''}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className={sx.label}>{t('settings.inv.source.location')}</span>
                        <select
                          className={cn(sx.control, 'mt-1.5')}
                          disabled={!canManage}
                          value={draft.channelInventoryLocationId ?? ''}
                          onChange={(e) => patchDraft({ channelInventoryLocationId: e.target.value || null })}
                        >
                          <option value="">{t('settings.inv.source.allLocations')}</option>
                          {draft.channelInventoryLocationId ? (
                            <option value={draft.channelInventoryLocationId}>
                              {t('settings.inv.source.locationOption', { id: draft.channelInventoryLocationId })}
                            </option>
                          ) : null}
                        </select>
                        <p className={sx.help}>{t('settings.inv.source.locationHelp')}</p>
                      </label>
                    </div>
                  ) : null}
                </SourceCard>
              </div>

              {modeSummary ? (
                <p className="mt-3 text-[13px] text-neutral-600 dark:text-neutral-300">{modeSummary}</p>
              ) : null}

              {s.stockMutationsLocked ? (
                <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                  {s.stockMutationsLockReason ?? t('settings.inv.source.locked')}
                </p>
              ) : null}

              <div className="mt-3">
                <Link to="/app/products/stock-sync" className={linkButtonClass}>
                  {t('settings.inv.source.syncLink')}
                  <ArrowRight className="size-4 rtl:-scale-x-100" />
                </Link>
              </div>
            </SettingsSection>

            <SettingsSection
              title={t('settings.inv.warehouse.title')}
              description={t('settings.inv.warehouse.desc')}
            >
              <SettingsField label={t('settings.inv.warehouse.rule')}>
                <select
                  className={sx.control}
                  disabled={!canManage}
                  value={draft.warehouseSelectionMode}
                  onChange={(e) =>
                    patchDraft({ warehouseSelectionMode: e.target.value as WarehouseSelectionMode })
                  }
                >
                  {WAREHOUSE_MODES.map((mode) => (
                    <option key={mode} value={mode}>
                      {t(`settings.inv.warehouse.${mode}` as const)}
                    </option>
                  ))}
                </select>
              </SettingsField>
              <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-neutral-200 px-3 py-2.5 dark:border-neutral-600">
                <div className="min-w-0">
                  <div className={sx.label}>{t('settings.inv.warehouse.split')}</div>
                  <p className={sx.help}>{t('settings.inv.warehouse.splitHelp')}</p>
                </div>
                <SettingsSoonPill />
              </div>
            </SettingsSection>

            <SettingsSection
              title={t('settings.inv.unmapped.title')}
              description={t('settings.inv.unmapped.desc')}
            >
              <SettingsToggleRow
                label={t('settings.inv.unmapped.label')}
                help={t('settings.inv.unmapped.help')}
                checked={draft.allowConfirmUnmapped}
                disabled={!canManage}
                onCheckedChange={(v) => patchDraft({ allowConfirmUnmapped: v })}
              />
            </SettingsSection>
          </>
        )}
      </InventorySettingsShell>

      <Dialog open={switchOpen} onOpenChange={setSwitchOpen}>
        <SettingsModalContent size="md">
          <SettingsModalHeader
            tone={pendingMode === 'AFTER_LEAD' && afterLeadSeed === 'zero' ? 'danger' : 'warning'}
            icon={<ArrowLeftRight className="size-5" strokeWidth={1.75} />}
            title={t('settings.inv.switch.title')}
            description={
              pendingMode === 'CHANNEL'
                ? t('settings.inv.switch.toChannel', { store: storeName })
                : t('settings.inv.switch.toAfterLead')
            }
          />
          <SettingsModalBody className="space-y-4">
            {pendingMode === 'CHANNEL' ? (
              <label className="block">
                <span className={sx.label}>{t('settings.inv.source.masterStore')}</span>
                <select
                  className={cn(sx.control, 'mt-1.5')}
                  value={masterId}
                  onChange={(e) => setPickedMasterId(e.target.value)}
                >
                  {connections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.externalAccountId ? ` · ${c.externalAccountId}` : ''}
                    </option>
                  ))}
                </select>
                <p className={sx.help}>{t('settings.inv.switch.masterHelp')}</p>
              </label>
            ) : (
              <div className="space-y-2.5">
                <p className="text-[12px] font-medium uppercase tracking-wide text-neutral-500">
                  {t('settings.inv.switch.startingPoint')}
                </p>
                <SettingsChoiceCard
                  selected={afterLeadSeed === 'copy'}
                  onSelect={() => setAfterLeadSeed('copy')}
                  title={t('settings.inv.switch.copyTitle')}
                  description={t('settings.inv.switch.copyDesc', { store: storeName })}
                />
                <SettingsChoiceCard
                  selected={afterLeadSeed === 'zero'}
                  onSelect={() => setAfterLeadSeed('zero')}
                  tone="danger"
                  title={t('settings.inv.switch.zeroTitle')}
                  description={t('settings.inv.switch.zeroDesc')}
                />
              </div>
            )}
          </SettingsModalBody>
          <SettingsModalFooter>
            <Button type="button" variant="secondary" onClick={() => setSwitchOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              variant={pendingMode === 'AFTER_LEAD' && afterLeadSeed === 'zero' ? 'destructive' : 'primary'}
              loading={saving}
              disabled={saving || (pendingMode === 'CHANNEL' && !masterId)}
              onClick={() => void confirmSwitch()}
            >
              {t('settings.inv.switch.confirm')}
            </Button>
          </SettingsModalFooter>
        </SettingsModalContent>
      </Dialog>
    </>
  )
}

function SourceCard({
  selected,
  disabled,
  recommended,
  icon,
  title,
  description,
  onSelect,
  children,
}: {
  selected: boolean
  disabled?: boolean
  recommended?: boolean
  icon: ReactNode
  title: string
  description: string
  onSelect: () => void
  children?: ReactNode
}) {
  const { t } = useI18n()
  return (
    <div
      role="radio"
      aria-checked={selected}
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled || undefined}
      onClick={() => {
        if (!disabled) onSelect()
      }}
      onKeyDown={(e) => {
        if (disabled) return
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onSelect()
        }
      }}
      className={cn(
        'relative flex h-full min-h-[140px] flex-col rounded-xl p-3.5 text-start transition-colors',
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
        selected
          ? 'border-2 border-primary bg-orange-50 dark:bg-primary/15'
          : 'border border-neutral-200 hover:bg-neutral-50 dark:border-neutral-600 dark:hover:bg-neutral-800/60',
      )}
    >
      <span
        className={cn(
          'absolute end-3 top-3 flex size-5 items-center justify-center rounded-full border',
          selected
            ? 'border-primary bg-primary text-white'
            : 'border-neutral-300 bg-white dark:border-neutral-500 dark:bg-neutral-900',
        )}
      >
        {selected ? <Check className="size-3" strokeWidth={3} /> : null}
      </span>
      <div className="flex items-start gap-2.5 pe-7">
        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-white shadow-sm ring-1 ring-black/5 dark:bg-neutral-950 dark:ring-white/10">
          {icon}
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[14px] font-semibold leading-5 text-neutral-900 dark:text-neutral-50">
              {title}
            </span>
            {recommended ? (
              <span className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary dark:bg-primary/20">
                {t('settings.inv.source.recommended')}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-[13px] leading-5 text-neutral-600 dark:text-neutral-300">{description}</p>
        </div>
      </div>
      {children}
    </div>
  )
}
