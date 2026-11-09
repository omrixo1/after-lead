import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'

import { Button } from '@afterlead/ui'
import { useI18n } from '@/lib/i18n'
import { WMS_HOME_PATH } from '@/lib/wms-features'
import { InventorySettingsShell } from '@/pages/settings/inventory/InventorySettingsShell'
import { useInventorySettingsForm } from '@/pages/settings/inventory/use-inventory-settings-form'
import { SettingsField, SettingsSection, SettingsToggleRow, sx } from '@/pages/settings/settings-ui'

const linkButtonClass =
  'mt-2 inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3.5 text-[13px] font-medium text-neutral-800 hover:bg-neutral-100 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800'

/** Inventory & WMS → Warehouse: WMS activation, packing / picking options, exit rule. */
export function SettingsWmsPage() {
  const { t } = useI18n()
  const form = useInventorySettingsForm()
  const { canManage, saving, patchDraft } = form

  return (
    <InventorySettingsShell form={form} sections={2}>
      {({ settings, draft }) => {
        const channelMode = settings.stockSourceMode === 'CHANNEL'
        return (
          <>
            <SettingsSection title={t('settings.inv.wms.title')} description={t('settings.inv.wms.flow')}>
              {!draft.wmsEnabled ? (
                <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/50 dark:bg-amber-950/30">
                  <p className="text-[14px] font-semibold text-amber-950 dark:text-amber-50">
                    {t('settings.inv.wms.enableTitle')}
                  </p>
                  <p className="mt-1 text-[13px] text-amber-900/80 dark:text-amber-100/80">
                    {t('settings.inv.wms.enableBody')}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    className="mt-3"
                    disabled={!canManage || channelMode || saving}
                    onClick={() => patchDraft({ wmsEnabled: true })}
                  >
                    {t('settings.inv.wms.enableTitle')}
                  </Button>
                  {channelMode ? (
                    <p className="mt-2 text-[12px] text-amber-800 dark:text-amber-200">
                      {t('settings.inv.wms.switchSourceFirst')}
                    </p>
                  ) : null}
                </div>
              ) : null}
              <SettingsToggleRow
                label={t('settings.inv.wms.toggle')}
                help={t('settings.inv.wms.toggleHelp')}
                checked={draft.wmsEnabled}
                disabled={!canManage || channelMode}
                onCheckedChange={(v) => patchDraft({ wmsEnabled: v })}
              />
              <Link to={draft.wmsEnabled ? WMS_HOME_PATH : '/app/products/locations'} className={linkButtonClass}>
                {draft.wmsEnabled ? t('wms.structure.settings.open') : t('wms.structure.settings.openWarehouses')}
                <ArrowRight className="size-4 rtl:-scale-x-100" />
              </Link>
            </SettingsSection>

            <SettingsSection title={t('settings.inv.wms.opsTitle')} description={t('settings.inv.wms.opsDesc')}>
              <SettingsToggleRow
                label={t('settings.inv.wms.packVerify')}
                help={t('settings.inv.wms.packVerifyHelp')}
                checked={draft.wmsPackVerify}
                disabled={!canManage || !draft.wmsEnabled}
                onCheckedChange={(v) => patchDraft({ wmsPackVerify: v })}
              />
              <SettingsToggleRow
                label={t('settings.inv.wms.waves')}
                help={t('settings.inv.wms.wavesHelp')}
                checked={draft.wmsWavePicking}
                disabled={!canManage || !draft.wmsEnabled}
                onCheckedChange={(v) => patchDraft({ wmsWavePicking: v })}
              />
              <SettingsField label={t('settings.inv.wms.issueRule')}>
                <select
                  className={sx.control}
                  disabled={!canManage || !draft.wmsEnabled}
                  value={draft.wmsIssueRule}
                  onChange={() => patchDraft({ wmsIssueRule: 'FIFO' })}
                >
                  <option value="FIFO">{t('settings.inv.wms.fifo')}</option>
                  <option value="FEFO" disabled>
                    {t('settings.inv.wms.fefoSoon')}
                  </option>
                </select>
              </SettingsField>
            </SettingsSection>
          </>
        )
      }}
    </InventorySettingsShell>
  )
}
