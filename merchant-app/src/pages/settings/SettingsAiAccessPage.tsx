import { useEffect, useState } from 'react'
import { Sparkles } from 'lucide-react'

import { Button } from '@afterlead/ui'
import { useAuth } from '@/auth/auth-context'
import {
  getAiAccessConfig,
  updateAiAccessConfig,
  type AiAccessConfig,
  type AiAccessSubject,
  type AiDataScopes,
} from '@/lib/ask-ai-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { SettingsPageSkeleton } from '@/pages/settings/settings-page-skeleton'
import {
  SettingsField,
  SettingsSection,
  sx,
} from '@/pages/settings/settings-ui'

type RoleKey = 'OWNER' | 'TENANT_ADMIN' | 'AGENT'

const ROLE_LABELS: Record<RoleKey, MessageKey> = {
  OWNER: 'settings.account.roleOwner',
  TENANT_ADMIN: 'settings.account.roleAdmin',
  AGENT: 'settings.account.roleAgent',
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
  const { t } = useI18n()
  const set = <K extends keyof AiDataScopes>(key: K, value: AiDataScopes[K]) =>
    onChange({ ...scopes, [key]: value })

  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <SettingsField label={t('assistant.access.scope.help')}>
        <p className="text-[12px] text-neutral-500">{t('assistant.access.scope.helpHint')}</p>
      </SettingsField>
      <SettingsField label={t('assistant.access.scope.orders')}>
        <select
          className={sx.control}
          disabled={disabled}
          value={scopes.orders}
          onChange={(e) => set('orders', e.target.value as AiDataScopes['orders'])}
        >
          <option value="none">{t('assistant.access.scope.none')}</option>
          <option value="mine">{t('assistant.access.scope.myOrders')}</option>
          <option value="all">{t('assistant.access.scope.all')}</option>
        </select>
      </SettingsField>
      <SettingsField label={t('assistant.access.scope.clients')}>
        <select
          className={sx.control}
          disabled={disabled}
          value={scopes.clients}
          onChange={(e) => set('clients', e.target.value as AiDataScopes['clients'])}
        >
          <option value="masked">{t('assistant.access.scope.clientsMasked')}</option>
          <option value="visible">{t('assistant.access.scope.clientsVisible')}</option>
        </select>
      </SettingsField>
      <SettingsField label={t('assistant.access.scope.productsStock')}>
        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            checked={scopes.productsStock}
            disabled={disabled}
            onChange={(e) => set('productsStock', e.target.checked)}
          />
          {t('assistant.access.allowed')}
        </label>
      </SettingsField>
      <SettingsField label={t('assistant.access.scope.analytics')}>
        <select
          className={sx.control}
          disabled={disabled}
          value={scopes.analytics}
          onChange={(e) =>
            set('analytics', e.target.value as AiDataScopes['analytics'])
          }
        >
          <option value="none">{t('assistant.access.scope.none')}</option>
          <option value="mine">{t('assistant.access.scope.myStats')}</option>
          <option value="all">{t('assistant.access.scope.all')}</option>
        </select>
      </SettingsField>
      <SettingsField label={t('assistant.access.scope.delivery')}>
        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            checked={scopes.delivery}
            disabled={disabled}
            onChange={(e) => set('delivery', e.target.checked)}
          />
          {t('assistant.access.allowed')}
        </label>
      </SettingsField>
      <SettingsField label={t('assistant.access.scope.finance')}>
        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            checked={scopes.finance}
            disabled={disabled}
            onChange={(e) => set('finance', e.target.checked)}
          />
          {t('assistant.access.scope.financeHint')}
        </label>
      </SettingsField>
      <SettingsField label={t('assistant.access.scope.salaries')}>
        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            checked={scopes.salaries}
            disabled={disabled || role !== 'OWNER'}
            onChange={(e) => set('salaries', e.target.checked)}
          />
          {t('assistant.access.scope.ownerOnly')}
        </label>
      </SettingsField>
      <SettingsField label={t('assistant.access.scope.settings')}>
        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            checked={scopes.settings}
            disabled={disabled}
            onChange={(e) => set('settings', e.target.checked)}
          />
          {t('assistant.access.allowed')}
        </label>
      </SettingsField>
      <SettingsField label={t('assistant.access.scope.actions')}>
        <label className="flex items-center gap-2 text-[13px] text-neutral-500">
          <input type="checkbox" checked={false} disabled />
          {t('assistant.access.scope.actionsDisabled')}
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
      setErr(e instanceof Error ? e.message : t('errors.generic'))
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
    return <SettingsPageSkeleton variant="form" withHeader />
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
              {t(ROLE_LABELS[r])}
            </button>
          ))}
        </div>

        <SettingsField label={t('assistant.access.access')}>
          <select
            className={sx.control}
            value={subject.access}
            onChange={(e) =>
              patchRole(roleTab, {
                access: e.target.value as 'allowed' | 'denied',
              })
            }
          >
            <option value="allowed">{t('assistant.access.allowed')}</option>
            <option value="denied">{t('assistant.access.denied')}</option>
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
          <SettingsField label={t('assistant.access.team')}>
            <select
              className={sx.control}
              value={overrideTeamId}
              onChange={(e) => setOverrideTeamId(e.target.value)}
            >
              <option value="">{t('assistant.access.choose')}</option>
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                  {config.teams[team.id] ? ` ${t('assistant.access.overridden')}` : ''}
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
                  {t('assistant.access.allow')}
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
                  {t('assistant.access.deny')}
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
                  {t('assistant.access.remove')}
                </Button>
              </div>
            ) : null}
          </SettingsField>

          <SettingsField label={t('assistant.access.user')}>
            <select
              className={sx.control}
              value={overrideUserId}
              onChange={(e) => setOverrideUserId(e.target.value)}
            >
              <option value="">{t('assistant.access.choose')}</option>
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.label} ({m.role in ROLE_LABELS ? t(ROLE_LABELS[m.role as RoleKey]) : m.role})
                  {config.users[m.userId] ? ` ${t('assistant.access.overridden')}` : ''}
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
                  {t('assistant.access.allow')}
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
                  {t('assistant.access.deny')}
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
                  {t('assistant.access.remove')}
                </Button>
              </div>
            ) : null}
          </SettingsField>
        </div>
      </SettingsSection>

      <div className="flex justify-end">
        <Button type="button" onClick={() => void save()} loading={busy}>
          {t('assistant.access.save')}
        </Button>
      </div>
    </div>
  )
}
