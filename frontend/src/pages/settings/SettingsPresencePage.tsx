import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'

import { canManageTeam } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { Switch } from '@/components/ui/switch'
import { fetchPresenceSettings, savePresenceSettings } from '@/lib/team-api'
import { useMyAccess } from '@/lib/use-my-access'
import { cn } from '@/lib/utils'
import {
  SettingsPageHeader,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  SettingsSection,
  SettingsToast,
  sx,
  useSettingsToast,
} from '@/pages/settings/settings-ui'

export function SettingsPresencePage() {
  const { token, user } = useAuth()
  const { can: canPerm } = useMyAccess(token)
  const manage = canManageTeam(user) || canPerm('users.manage')
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()
  const [enabled, setEnabled] = useState(false)
  const [idleMinutes, setIdleMinutes] = useState(15)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!token) return
    fetchPresenceSettings(token)
      .then((res) => {
        setEnabled(res.autoAbsentEnabled)
        setIdleMinutes(res.idleMinutes)
      })
      .catch((err) => showError(err instanceof Error ? err.message : 'Erreur'))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  if (!manage) {
    return (
      <div className={sx.page}>
        <SettingsPageHeader title="Présence" description="Absence automatique en cas d’inactivité." />
        <SettingsReadonlyBanner />
      </div>
    )
  }
  if (loading) return <SettingsPageSkeleton variant="form" />

  return (
    <div className={sx.page}>
      <SettingsPageHeader
        title="Présence"
        description="Qui est disponible pour recevoir des commandes et des tâches."
      />

      <SettingsSection
        title="Absence automatique"
        description="Un membre inactif trop longtemps est marqué absent ; son travail part chez ses remplaçants."
      >
        <div className="flex items-center justify-between gap-4 border-b border-neutral-200 py-3.5 dark:border-neutral-700">
          <div className="min-w-0">
            <div className={sx.label}>Absence automatique en cas d’inactivité</div>
            <p className={sx.help}>
              Quand c’est activé, un membre est marqué absent après le délai ci-dessous sans activité, et
              présent à nouveau dès son retour. Les commandes et tâches des absents vont à leurs remplaçants.
            </p>
          </div>
          <Switch checked={enabled} onCheckedChange={setEnabled} aria-label="Absence automatique en cas d’inactivité" />
        </div>

        <div className="py-3.5">
          <label className="block">
            <span className={sx.label}>Délai d’inactivité (minutes)</span>
            <input
              type="number"
              min={1}
              max={240}
              className={cn(sx.control, 'mt-1.5 max-w-[160px]')}
              value={idleMinutes}
              disabled={!enabled}
              onChange={(event) => setIdleMinutes(Number(event.target.value))}
            />
            <span className={sx.help}>Par défaut : 15 minutes.</span>
          </label>
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            className={sx.btnPrimary}
            disabled={saving}
            onClick={async () => {
              if (!token) return
              setSaving(true)
              try {
                await savePresenceSettings(token, { autoAbsentEnabled: enabled, idleMinutes })
                showSuccess('Réglages de présence enregistrés')
              } catch (err) {
                showError(err instanceof Error ? err.message : 'Erreur')
              } finally {
                setSaving(false)
              }
            }}
          >
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            Enregistrer
          </button>
        </div>
      </SettingsSection>

      {toast ? <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} /> : null}
    </div>
  )
}
