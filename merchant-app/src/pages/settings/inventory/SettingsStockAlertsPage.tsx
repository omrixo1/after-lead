import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'

import { InfoTip } from '@afterlead/ui'

import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { InventorySettingsShell } from '@/pages/settings/inventory/InventorySettingsShell'
import { useInventorySettingsForm } from '@/pages/settings/inventory/use-inventory-settings-form'
import { SettingsSection, SettingsToggleRow, sx } from '@/pages/settings/settings-ui'

const linkButtonClass =
  'inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-surface-2 px-3.5 text-body-md text-neutral-800 hover:bg-neutral-100 dark:border-neutral-600 dark:text-neutral-100 dark:hover:bg-neutral-800'

/** Inventory & WMS → Stock alerts: low-stock signal + default threshold, QC dwell alert. */
export function SettingsStockAlertsPage() {
  const { t } = useI18n()
  const form = useInventorySettingsForm()
  const { canManage, patchDraft } = form

  return (
    <InventorySettingsShell form={form} sections={2}>
      {({ draft }) => (
        <>
          <SettingsSection span="1" title={t('settings.inv.alerts.lowTitle')} tip={t('settings.inv.alerts.lowDesc')}>
            <SettingsToggleRow
              label={t('settings.inv.alerts.notify')}
              tip={t('settings.inv.alerts.notifyHelp')}
              checked={draft.lowStockNotify}
              disabled={!canManage}
              onCheckedChange={(v) => patchDraft({ lowStockNotify: v })}
            />
            <NumberRow
              label={t('settings.inv.alerts.threshold')}
              help={t('settings.inv.alerts.thresholdHelp')}
              unit={t('settings.inv.alerts.units')}
              min={0}
              value={draft.defaultReorderPoint}
              disabled={!canManage}
              onChange={(n) => patchDraft({ defaultReorderPoint: Math.max(0, Math.floor(n || 0)) })}
            />
            <div className="pt-1">
              <Link to="/app/settings/notifications" className={linkButtonClass}>
                {t('settings.inv.alerts.notificationsLink')}
                <ArrowRight className="size-4 rtl:-scale-x-100" />
              </Link>
            </div>
          </SettingsSection>

          <SettingsSection span="1" title={t('settings.inv.alerts.qcTitle')} tip={t('settings.inv.alerts.qcDesc')}>
            <NumberRow
              label={t('settings.inventory.qcAlertHours')}
              help={t('settings.inventory.qcAlertHoursHelp')}
              unit={t('settings.inventory.qcAlertHoursUnit')}
              min={1}
              max={720}
              value={draft.qcAlertHours}
              disabled={!canManage}
              onChange={(n) => patchDraft({ qcAlertHours: Math.min(720, Math.max(1, Math.floor(n || 48))) })}
            />
          </SettingsSection>
        </>
      )}
    </InventorySettingsShell>
  )
}

function NumberRow({
  label,
  help,
  unit,
  min,
  max,
  value,
  disabled,
  onChange,
}: {
  label: string
  help: string
  unit: string
  min: number
  max?: number
  value: number
  disabled: boolean
  onChange: (n: number) => void
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={sx.label}>{label}</span>
          <InfoTip text={help} />
        </div>
      </div>
      <span className={cn('relative block shrink-0', sx.fieldNumber)}>
        <input
          type="number"
          min={min}
          max={max}
          aria-label={label}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className={cn(sx.control, 'pe-14')}
        />
        <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-body-sm text-neutral-500">
          {unit}
        </span>
      </span>
    </div>
  )
}
