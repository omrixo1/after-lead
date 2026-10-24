import { useEffect, useState } from 'react'
import { Loader2, Sparkles } from 'lucide-react'

import { Button } from '@afterlead/ui'
import { useAuth } from '@/auth/auth-context'
import {
  getAiAccessConfig,
  updateAiAccessConfig,
  type AiAccessConfig,
  type AiAccessSubject,
  type AiDataScopes,
} from '@/lib/ask-ai-api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import {
  SettingsField,
  SettingsSection,
  sx,
} from '@/pages/settings/settings-ui'

type RoleKey = 'OWNER' | 'TENANT_ADMIN' | 'AGENT'

const ROLE_LABELS: Record<RoleKey, string> = {
  OWNER: 'Propriétaire',
  TENANT_ADMIN: 'Admin',
  AGENT: 'Agent',
}

function ScopeEditors({
  scopes,
  role,
  disabled,
  onChange,
}: {
  scopes: AiDataScopes
  role: RoleKey
  disabled?: boolean
  onChange: (next: AiDataScopes) => void
}) {
  const set = <K extends keyof AiDataScopes>(key: K, value: AiDataScopes[K]) =>
    onChange({ ...scopes, [key]: value })

  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <SettingsField label="Aide & documentation">
        <p className="text-[12px] text-neutral-500">Toujours actif si l’accès est autorisé.</p>
      </SettingsField>
      <SettingsField label="Commandes">
        <select
          className={sx.control}
          disabled={disabled}
          value={scopes.orders}
          onChange={(e) => set('orders', e.target.value as AiDataScopes['orders'])}
        >
          <option value="none">Aucune</option>
          <option value="mine">Mes commandes uniquement</option>
          <option value="all">Toutes</option>
        </select>
      </SettingsField>
      <SettingsField label="Clients">
        <select
          className={sx.control}
          disabled={disabled}
          value={scopes.clients}
          onChange={(e) => set('clients', e.target.value as AiDataScopes['clients'])}
        >
          <option value="masked">Noms & téléphones masqués</option>
          <option value="visible">Visibles</option>
        </select>
      </SettingsField>
      <SettingsField label="Produits & stock">
        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            checked={scopes.productsStock}
            disabled={disabled}
            onChange={(e) => set('productsStock', e.target.checked)}
          />
          Autorisé
        </label>
      </SettingsField>
      <SettingsField label="Analytique">
        <select
          className={sx.control}
          disabled={disabled}
          value={scopes.analytics}
          onChange={(e) =>
            set('analytics', e.target.value as AiDataScopes['analytics'])
          }
        >
          <option value="none">Aucune</option>
          <option value="mine">Mes statistiques uniquement</option>
          <option value="all">Toutes</option>
        </select>
      </SettingsField>
      <SettingsField label="Livraison & transporteurs">
        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            checked={scopes.delivery}
            disabled={disabled}
            onChange={(e) => set('delivery', e.target.checked)}
          />
          Autorisé
        </label>
      </SettingsField>
      <SettingsField label="Finance">
        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            checked={scopes.finance}
            disabled={disabled}
            onChange={(e) => set('finance', e.target.checked)}
          />
          Encaissements, dépenses, P&amp;L
        </label>
      </SettingsField>
      <SettingsField label="Salaires & commissions">
        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            checked={scopes.salaries}
            disabled={disabled || role !== 'OWNER'}
            onChange={(e) => set('salaries', e.target.checked)}
          />
          Owner uniquement
        </label>
      </SettingsField>
      <SettingsField label="Réglages (lecture)">
        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            checked={scopes.settings}
            disabled={disabled}
            onChange={(e) => set('settings', e.target.checked)}
          />
          Autorisé
        </label>
      </SettingsField>
      <SettingsField label="Actions (phase 2)">
        <label className="flex items-center gap-2 text-[13px] text-neutral-500">
          <input type="checkbox" checked={false} disabled />
          Désactivé pour tout le monde
        </label>
      </SettingsField>
    </div>
  )
}

export function SettingsAiAccessPage() {
  const { token } = useAuth()
  const { t } = useI18n()
  const [config, setConfig] = useState<AiAccessConfig | null>(null)
  const [teams, setTeams] = useState<Array<{ id: string; name: string }>>([])
  const [members, setMembers] = useState<
    Array<{ userId: string; role: string; label: string }>
  >([])
  const [roleTab, setRoleTab] = useState<RoleKey>('AGENT')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [overrideTeamId, setOverrideTeamId] = useState('')
  const [overrideUserId, setOverrideUserId] = useState('')

  useEffect(() => {
    if (!token) return
    void getAiAccessConfig(token)
      .then((res) => {
        setConfig(res.config)
        setTeams(res.teams)
        setMembers(res.members)
      })
      .catch((e: Error) => setErr(e.message))
  }, [token])

  async function save() {
    if (!token || !config) return
    setBusy(true)
    setErr(null)
    setMsg(null)
    try {
      const res = await updateAiAccessConfig(token, config)
      setConfig(res.config)
      setMsg(t('assistant.access.saved'))
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Erreur')
    } finally {
      setBusy(false)
    }
  }

  function patchRole(role: RoleKey, patch: Partial<AiAccessSubject>) {
    if (!config) return
    setConfig({
      ...config,
      roles: {
        ...config.roles,
        [role]: {
          ...config.roles[role],
          ...patch,
          scopes: patch.scopes
            ? { ...config.roles[role].scopes, ...patch.scopes }
            : config.roles[role].scopes,
        },
      },
    })
  }

  if (!config) {
    return (
      <div className="flex items-center gap-2 py-10 text-sm text-neutral-500">
        <Loader2 className="size-4 animate-spin" />
        Chargement…
      </div>
    )
  }

  const subject = config.roles[roleTab]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-[22px] font-semibold tracking-tight">
          <Sparkles className="size-5 text-[var(--brand-orange)]" />
          {t('settings.nav.aiAccess')}
        </h1>
        <p className="mt-1 max-w-2xl text-[13px] text-neutral-500">
          {t('assistant.access.pageDesc')}
        </p>
      </div>

      {err ? <p className="text-sm text-red-600">{err}</p> : null}
      {msg ? <p className="text-sm text-emerald-700">{msg}</p> : null}

      <SettingsSection
        title={t('assistant.access.rolesTitle')}
        description={t('assistant.access.rolesDesc')}
      >
        <div className="mb-4 flex flex-wrap gap-2">
          {(Object.keys(ROLE_LABELS) as RoleKey[]).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRoleTab(r)}
              className={cn(
                'rounded-lg border px-3 py-1.5 text-[13px] font-medium',
                roleTab === r
                  ? 'border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900'
                  : 'border-neutral-200 hover:bg-neutral-50 dark:border-white/10 dark:hover:bg-white/5',
              )}
            >
              {ROLE_LABELS[r]}
            </button>
          ))}
        </div>

        <SettingsField label="Accès">
          <select
            className={sx.control}
            value={subject.access}
            onChange={(e) =>
              patchRole(roleTab, {
                access: e.target.value as 'allowed' | 'denied',
              })
            }
          >
            <option value="allowed">Autorisé</option>
            <option value="denied">Non autorisé</option>
          </select>
        </SettingsField>

        <ScopeEditors
          scopes={subject.scopes}
          role={roleTab}
          disabled={subject.access === 'denied'}
          onChange={(scopes) => patchRole(roleTab, { scopes })}
        />
      </SettingsSection>

      <SettingsSection
        title={t('assistant.access.overridesTitle')}
        description={t('assistant.access.overridesDesc')}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <SettingsField label="Équipe">
            <select
              className={sx.control}
              value={overrideTeamId}
              onChange={(e) => setOverrideTeamId(e.target.value)}
            >
              <option value="">— Choisir —</option>
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                  {config.teams[team.id] ? ' (surcharge)' : ''}
                </option>
              ))}
            </select>
            {overrideTeamId ? (
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setConfig({
                      ...config,
                      teams: {
                        ...config.teams,
                        [overrideTeamId]: { access: 'allowed' },
                      },
                    })
                  }
                >
                  Autoriser
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setConfig({
                      ...config,
                      teams: {
                        ...config.teams,
                        [overrideTeamId]: { access: 'denied' },
                      },
                    })
                  }
                >
                  Refuser
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    const next = { ...config.teams }
                    delete next[overrideTeamId]
                    setConfig({ ...config, teams: next })
                  }}
                >
                  Retirer
                </Button>
              </div>
            ) : null}
          </SettingsField>

          <SettingsField label="Utilisateur">
            <select
              className={sx.control}
              value={overrideUserId}
              onChange={(e) => setOverrideUserId(e.target.value)}
            >
              <option value="">— Choisir —</option>
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.label} ({m.role})
                  {config.users[m.userId] ? ' (surcharge)' : ''}
                </option>
              ))}
            </select>
            {overrideUserId ? (
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setConfig({
                      ...config,
                      users: {
                        ...config.users,
                        [overrideUserId]: { access: 'allowed' },
                      },
                    })
                  }
                >
                  Autoriser
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setConfig({
                      ...config,
                      users: {
                        ...config.users,
                        [overrideUserId]: { access: 'denied' },
                      },
                    })
                  }
                >
                  Refuser
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    const next = { ...config.users }
                    delete next[overrideUserId]
                    setConfig({ ...config, users: next })
                  }}
                >
                  Retirer
                </Button>
              </div>
            ) : null}
          </SettingsField>
        </div>
      </SettingsSection>

      <div className="flex justify-end">
        <Button type="button" onClick={() => void save()} disabled={busy}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : null}
          {t('assistant.access.save')}
        </Button>
      </div>
    </div>
  )
}
