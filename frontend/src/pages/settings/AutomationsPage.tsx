import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import { Switch } from '@/components/ui/switch'
import { ApiError } from '@/lib/api'
import {
  dryRunAutomation,
  fetchAutomations,
  installAutomationTemplates,
  setAutomationEnabled,
  type AutomationRule,
} from '@/lib/automations-api'

export function AutomationsPage() {
  const { token } = useAuth()
  const [rules, setRules] = useState<AutomationRule[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [report, setReport] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!token) return
    try {
      setRules(await fetchAutomations(token))
      setError(null)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Impossible de charger les automatisations')
    }
  }, [token])

  useEffect(() => {
    void load()
  }, [load])

  async function install() {
    if (!token) return
    setBusy('install')
    try {
      setRules(await installAutomationTemplates(token))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Installation impossible')
    } finally {
      setBusy(null)
    }
  }

  async function toggle(rule: AutomationRule, enabled: boolean) {
    if (!token) return
    setBusy(rule.id)
    try {
      await setAutomationEnabled(token, rule.id, enabled)
      await load()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Mise à jour impossible')
    } finally {
      setBusy(null)
    }
  }

  async function test(rule: AutomationRule) {
    if (!token) return
    setBusy(rule.id)
    try {
      const result = await dryRunAutomation(token, rule.id)
      setReport(`${rule.name} : ${result.matches.length} sur ${result.tested} commandes récentes.`)
      await load()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Test impossible')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Automatisations</h1>
          <p className="text-sm text-muted-foreground">
            Une règle écoute un événement du cycle de vie, vérifie des conditions, puis agit via les mêmes
            services que l’équipe. Les modèles sont installés désactivés.
          </p>
        </div>
        <button
          type="button"
          className="rounded-md border px-3 py-2 text-sm"
          disabled={busy === 'install'}
          onClick={() => void install()}
        >
          Installer les modèles
        </button>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {report ? <p className="text-sm">{report}</p> : null}
      <div className="flex flex-col gap-3">
        {rules.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune règle. Installez les quatre modèles pour commencer.</p>
        ) : null}
        {rules.map((rule) => (
          <article key={rule.id} className="rounded-lg border p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-medium">{rule.name}</h2>
                <p className="text-xs text-muted-foreground">
                  {rule.enabled ? 'Active' : 'Désactivée'}
                  {rule.templateKey ? ` · ${rule.templateKey}` : ''}
                </p>
              </div>
              <Switch
                checked={rule.enabled}
                disabled={busy === rule.id}
                onCheckedChange={(checked) => void toggle(rule, checked)}
              />
            </div>
            <div className="mt-3 flex items-center justify-between gap-3">
              <button
                type="button"
                className="text-sm underline"
                disabled={busy === rule.id}
                onClick={() => void test(rule)}
              >
                Tester sur les 20 dernières commandes
              </button>
              <span className="text-xs text-muted-foreground">{rule.executions.length} exécutions récentes</span>
            </div>
            {rule.executions.length > 0 ? (
              <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                {rule.executions.slice(0, 5).map((execution) => (
                  <li key={execution.id}>
                    {execution.dryRun ? 'Test' : 'Exécution'} · {execution.status}
                    {execution.orderId ? ` · ${execution.orderId.slice(0, 8)}` : ''}
                  </li>
                ))}
              </ul>
            ) : null}
          </article>
        ))}
      </div>
    </div>
  )
}
