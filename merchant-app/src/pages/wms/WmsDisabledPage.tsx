import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { Button } from '@afterlead/ui'
import { useI18n } from '@/lib/i18n'
import { patchInventorySettings } from '@/lib/inventory-api'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'

export function WmsDisabledPage() {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const canEnable = canManageApps(user)

  return (
    <div className="grid h-full place-items-center p-6">
      <div className="w-full max-w-md rounded-[20px] border-0 border-0-[var(--settings-border-0)] bg-[var(--card-bg)] p-6 shadow-card text-[var(--settings-label)]">
        <h1 className="text-heading-lg">{t('wms.layout.wmsDisabledTitle')}</h1>
        <p className="mt-2 text-page-title text-[var(--settings-body)]">{t('wms.layout.wmsDisabledBody')}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {canEnable ? (
            <Button
              type="button"
              disabled={busy || !token || !scope}
              onClick={() => {
                if (!token || !scope) return
                setBusy(true)
                setError(null)
                void patchInventorySettings(token, { wmsEnabled: true })
                  .then(() =>
                    qc.invalidateQueries({ queryKey: queryKeys.config.settings(scope, 'inventory') }),
                  )
                  .catch((e: unknown) => setError(e instanceof Error ? e.message : ''))
                  .finally(() => setBusy(false))
              }}
            >
              {t('wms.layout.wmsEnable')}
            </Button>
          ) : null}
          <Link
            to="/app/settings/inventaire/entrepot"
            className="inline-flex h-8 items-center rounded-md border border-[var(--settings-border)] px-3 text-button"
          >
            {t('settings.inv.tab.wms')}
          </Link>
        </div>
        {error ? <p className="mt-2 text-button text-destructive">{error}</p> : null}
      </div>
    </div>
  )
}
