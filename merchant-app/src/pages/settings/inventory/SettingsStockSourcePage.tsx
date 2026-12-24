import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeftRight, ArrowRight } from 'lucide-react'

import { Button } from '@afterlead/ui'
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
  SettingsHelper,
  SettingsModalBody,
  SettingsModalContent,
  SettingsModalFooter,
  SettingsModalHeader,
  SettingsSection,
  SettingsSegmented,
  SettingsSoonPill,
  SettingsToggleRow,
  sx,
} from '@/pages/settings/settings-ui'

type StoreConnection = { id: string; name: string; provider: string; externalAccountId?: string }

const WAREHOUSE_MODES: WarehouseSelectionMode[] = ['DEFAULT', 'PRIORITY', 'PROXIMITY']

const linkButtonClass =
  'inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-surface-2 px-3.5 text-body-md text-neutral-800 hover:bg-neutral-100 dark:border-neutral-600 dark:text-neutral-100 dark:hover:bg-neutral-800'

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
      <InventorySettingsShell form={form} skeleton="form" sections={3}>
        {({ settings: s, draft }) => (
          <>
            <SettingsSection span="2" title={t('settings.inv.source.title')} tip={t('settings.inv.source.desc')}>
              <SettingsSegmented
                ariaLabel={t('settings.inv.source.title')}
                disabled={!canManage || saving}
                value={s.stockSourceMode}
                onChange={(id) => {
                  if (id === 'CHANNEL' && !connections.length) return
                  requestSwitch(id as 'AFTER_LEAD' | 'CHANNEL')
                }}
                items={[
                  { id: 'AFTER_LEAD', label: t('settings.inv.source.afterLeadTitle') },
                  { id: 'CHANNEL', label: t('settings.inv.source.shopTitle') },
                ]}
              />
              <SettingsHelper>
                {s.stockSourceMode === 'CHANNEL'
                  ? t('settings.inv.source.shopDesc')
                  : t('settings.inv.source.afterLeadDesc')}
              </SettingsHelper>
              {s.stockSourceMode === 'CHANNEL' ? (
                <>
                  <SettingsField label={t('settings.inv.source.masterStore')} kind="select">
                    <select
                      className={sx.control}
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
                  </SettingsField>
                  <SettingsField label={t('settings.inv.source.location')} kind="select" help={t('settings.inv.source.locationHelp')}>
                    <select
                      className={sx.control}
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
                  </SettingsField>
                </>
              ) : null}

              {modeSummary ? <SettingsHelper>{modeSummary}</SettingsHelper> : null}

              {s.stockMutationsLocked ? (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                  {s.stockMutationsLockReason ?? t('settings.inv.source.locked')}
                </p>
              ) : null}

              <Link to="/app/products/stock-sync" className={linkButtonClass}>
                {t('settings.inv.source.syncLink')}
                <ArrowRight className="size-4 rtl:-scale-x-100" />
              </Link>
            </SettingsSection>

            <SettingsSection span="1"
              title={t('settings.inv.warehouse.title')}
              tip={t('settings.inv.warehouse.desc')}
            >
              <SettingsField label={t('settings.inv.warehouse.rule')}>
                <SettingsSegmented
                  ariaLabel={t('settings.inv.warehouse.rule')}
                  disabled={!canManage}
                  value={draft.warehouseSelectionMode}
                  onChange={(id) =>
                    patchDraft({ warehouseSelectionMode: id as WarehouseSelectionMode })
                  }
                  items={WAREHOUSE_MODES.map((mode) => ({
                    id: mode,
                    label: t(`settings.inv.warehouse.${mode}` as const),
                  }))}
                />
              </SettingsField>
              <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-neutral-200 px-3 py-2.5 dark:border-neutral-600">
                <div className="min-w-0">
                  <div className={sx.label}>{t('settings.inv.warehouse.split')}</div>
                  <p className={sx.help}>{t('settings.inv.warehouse.splitHelp')}</p>
                </div>
                <SettingsSoonPill />
              </div>
            </SettingsSection>

            <SettingsSection span="1"
              title={t('settings.inv.unmapped.title')}
              tip={t('settings.inv.unmapped.desc')}
            >
              <SettingsToggleRow
                label={t('settings.inv.unmapped.label')}
                tip={t('settings.inv.unmapped.help')}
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
                <p className="text-th uppercase tracking-wide text-neutral-500">
                  {t('settings.inv.switch.startingPoint')}
                </p>
                <SettingsChoiceCard
                  selected={afterLeadSeed === 'copy'}
                  onSelect={() => setAfterLeadSeed('copy')}
                  title={t('settings.inv.switch.copyTitle')}
                  tip={t('settings.inv.switch.copyDesc', { store: storeName })}
                />
                <SettingsChoiceCard
                  selected={afterLeadSeed === 'zero'}
                  onSelect={() => setAfterLeadSeed('zero')}
                  tone="danger"
                  title={t('settings.inv.switch.zeroTitle')}
                  tip={t('settings.inv.switch.zeroDesc')}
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
