import type { ReactNode } from 'react'

import { useI18n } from '@/lib/i18n'
import type { InventorySettings } from '@/lib/inventory-api'
import {
  SettingsDirtyBar,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  SettingsSections,
} from '@/pages/settings/settings-ui'
import type {
  InventoryDraft,
  InventorySettingsForm,
} from '@/pages/settings/inventory/use-inventory-settings-form'

/** Dirty bar + read-only banner + loading / error states shared by the Inventory & WMS sub-pages. */
export function InventorySettingsShell({
  form,
  skeleton = 'form',
  sections = 1,
  children,
}: {
  form: InventorySettingsForm
  skeleton?: 'form' | 'inventory'
  sections?: number
  children: (state: { settings: InventorySettings; draft: InventoryDraft; baseline: InventoryDraft }) => ReactNode
}) {
  const { t } = useI18n()
  const { settings, draft, baseline, loading, error, canManage } = form

  if (loading) return <SettingsPageSkeleton variant={skeleton} withHeader={false} sections={sections} />
  if (!settings || !draft || !baseline) {
    return <p className="text-body-md text-destructive">{error ?? t('common.error')}</p>
  }

  return (
    <>
      {!canManage ? <SettingsReadonlyBanner /> : null}
      <SettingsSections>{children({ settings, draft, baseline })}</SettingsSections>
      {canManage ? (
        <SettingsDirtyBar
          dirty={form.dirty}
          saving={form.saving}
          onCancel={form.cancel}
          onSave={() => void form.save()}
          error={form.error}
        />
      ) : null}
    </>
  )
}
