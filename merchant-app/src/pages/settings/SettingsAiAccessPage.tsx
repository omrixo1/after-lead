import { useEffect, useMemo, useState } from 'react'
import { Search, Sparkles } from 'lucide-react'

import { Button, InfoTip } from '@afterlead/ui'
import { useAuth } from '@/auth/auth-context'
import {
  resolveEffectiveAccess,
  resolveRoleTeamAccess,
  setUserAccessChoice,
  userAccessChoice,
  type AiAccessChoice,
  type AiAccessFlag,
} from '@/lib/ai-access-resolve'
import {
  getAiAccessConfig,
  updateAiAccessConfig,
  type AiAccessConfig,
  type AiAccessMemberRow,
  type AiAccessSubject,
  type AiDataScopes,
} from '@/lib/ask-ai-api'
import { useInvalidateConfig } from '@/lib/config-queries'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { Avatar } from '@/pages/settings/SettingsUsersPage'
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

const PAGE_SIZE = 10

function accessLabelKey(flag: AiAccessFlag): MessageKey {
  return flag === 'allowed' ? 'assistant.access.enabled' : 'assistant.access.hidden'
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
        <p className="text-label-sm text-neutral-500">{t('assistant.access.scope.helpHint')}</p>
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
        <label className="flex items-center gap-2 text-label">
          <input
            type="checkbox"
            checked={scopes.productsStock}
            disabled={disabled}
            onChange={(e) => set('productsStock', e.target.checked)}
          />
          {t('assistant.access.enabled')}
        </label>
      </SettingsField>
      <SettingsField label={t('assistant.access.scope.analytics')}>
        <select
          className={sx.control}
          disabled={disabled}
          value={scopes.analytics}
          onChange={(e) => set('analytics', e.target.value as AiDataScopes['analytics'])}
        >
          <option value="none">{t('assistant.access.scope.none')}</option>
          <option value="mine">{t('assistant.access.scope.myStats')}</option>
          <option value="all">{t('assistant.access.scope.all')}</option>
        </select>
      </SettingsField>
      <SettingsField label={t('assistant.access.scope.delivery')}>
        <label className="flex items-center gap-2 text-label">
          <input
            type="checkbox"
            checked={scopes.delivery}
            disabled={disabled}
            onChange={(e) => set('delivery', e.target.checked)}
          />
          {t('assistant.access.enabled')}
        </label>
      </SettingsField>
      <SettingsField label={t('assistant.access.scope.finance')}>
        <label className="flex items-center gap-2 text-label">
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
        <label className="flex items-center gap-2 text-label">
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
        <label className="flex items-center gap-2 text-label">
          <input
            type="checkbox"
            checked={scopes.settings}
            disabled={disabled}
            onChange={(e) => set('settings', e.target.checked)}
          />
          {t('assistant.access.enabled')}
        </label>
      </SettingsField>
      <SettingsField label={t('assistant.access.scope.actions')}>
        <label className="flex items-center gap-2 text-label text-neutral-500">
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
  const scope = useQueryScope()
  const invalidateConfig = useInvalidateConfig()
  const [config, setConfig] = useState<AiAccessConfig | null>(null)
  const [teams, setTeams] = useState<Array<{ id: string; name: string }>>([])
  const [members, setMembers] = useState<AiAccessMemberRow[]>([])
  const [roleTab, setRoleTab] = useState<RoleKey>('AGENT')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [peopleQ, setPeopleQ] = useState('')
  const [peopleRole, setPeopleRole] = useState<'all' | RoleKey>('all')
  const [peoplePage, setPeoplePage] = useState(1)
  const [bulkTeamId, setBulkTeamId] = useState('')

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
      // Refresh members effective flags from server.
      const fresh = await getAiAccessConfig(token)
      setMembers(fresh.members)
      setTeams(fresh.teams)
      setMsg(t('assistant.access.saved'))
      if (scope) await invalidateConfig(scope)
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

  function setPersonChoice(userId: string, choice: AiAccessChoice) {
    if (!config) return
    setConfig(setUserAccessChoice(config, userId, choice))
  }

  function disableTeam(teamId: string) {
    if (!config || !teamId) return
    setConfig({
      ...config,
      teams: {
        ...config.teams,
        [teamId]: { access: 'denied' },
      },
    })
    const name = teams.find((x) => x.id === teamId)?.name ?? teamId
    setMsg(t('assistant.access.teamBulkDone', { name }))
    setBulkTeamId('')
  }

  const filteredPeople = useMemo(() => {
    if (!config) return []
    const q = peopleQ.trim().toLowerCase()
    return members.filter((m) => {
      if (peopleRole !== 'all') {
        const rk =
          m.role === 'OWNER' || m.role === 'TENANT_ADMIN' ? m.role : 'AGENT'
        if (rk !== peopleRole) return false
      }
      if (!q) return true
      const hay = `${m.label} ${m.email ?? ''} ${m.phone ?? ''} ${m.teams.map((x) => x.name).join(' ')}`.toLowerCase()
      return hay.includes(q)
    })
  }, [members, config, peopleQ, peopleRole])

  const peoplePages = Math.max(1, Math.ceil(filteredPeople.length / PAGE_SIZE))
  const pagePeople = filteredPeople.slice((peoplePage - 1) * PAGE_SIZE, peoplePage * PAGE_SIZE)

  if (!config) {
    return <SettingsPageSkeleton variant="form" withHeader />
  }

  const subject = config.roles[roleTab]
  const scopesVisible = subject.access === 'allowed'

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-page-title tracking-tight">
          <Sparkles className="size-5 text-[var(--brand-orange)]" />
          {t('settings.nav.aiAccess')}
          <InfoTip text={t('assistant.access.auditTip')} />
        </h1>
        <p className="mt-1 max-w-2xl text-page-title text-neutral-500">{t('assistant.access.pageDesc')}</p>
      </div>

      {err ? <p className="text-sm text-red-600">{err}</p> : null}
      {msg ? <p className="text-sm text-emerald-700">{msg}</p> : null}

      <SettingsSection title={t('assistant.access.rolesTitle')} tip={t('assistant.access.rolesDesc')}>
        <div className="mb-4 flex flex-wrap gap-2">
          {(Object.keys(ROLE_LABELS) as RoleKey[]).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRoleTab(r)}
              className={cn(
                'rounded-lg border px-3 py-1.5 text-button',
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
            <option value="allowed">{t('assistant.access.enabled')}</option>
            <option value="denied">{t('assistant.access.hidden')}</option>
          </select>
        </SettingsField>

        {scopesVisible ? (
          <ScopeEditors
            scopes={subject.scopes}
            role={roleTab}
            onChange={(scopes) => patchRole(roleTab, { scopes })}
          />
        ) : null}
      </SettingsSection>

      <SettingsSection title={t('assistant.access.peopleTitle')} tip={t('assistant.access.overridesDesc')}>
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative min-w-0 flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" />
            <input
              type="search"
              name="app-search"
              autoComplete="off"
              className={cn(sx.control, 'ps-9')}
              value={peopleQ}
              onChange={(e) => {
                setPeopleQ(e.target.value)
                setPeoplePage(1)
              }}
              placeholder={t('assistant.access.peopleSearch')}
              aria-label={t('assistant.access.peopleSearch')}
            />
          </div>
          <select
            className={cn(sx.control, 'sm:w-44')}
            value={peopleRole}
            aria-label={t('assistant.access.peopleFilterRole')}
            onChange={(e) => {
              setPeopleRole(e.target.value as 'all' | RoleKey)
              setPeoplePage(1)
            }}
          >
            <option value="all">{t('assistant.access.peopleFilterAll')}</option>
            {(Object.keys(ROLE_LABELS) as RoleKey[]).map((r) => (
              <option key={r} value={r}>
                {t(ROLE_LABELS[r])}
              </option>
            ))}
          </select>
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:justify-end">
            <select
              className={cn(sx.control, 'sm:w-56')}
              value={bulkTeamId}
              onChange={(e) => setBulkTeamId(e.target.value)}
              aria-label={t('assistant.access.teamBulk')}
            >
              <option value="">{t('assistant.access.teamBulk')}</option>
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </select>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={!bulkTeamId}
              onClick={() => disableTeam(bulkTeamId)}
            >
              {t('assistant.access.hidden')}
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-surface-border bg-surface-2">
          <table className="w-full text-body-md">
            <thead>
              <tr className="border-b border-neutral-200 text-left text-body-xs uppercase tracking-wide text-neutral-400 dark:border-neutral-700">
                <th className="px-3 py-2.5 font-medium">{t('assistant.access.col.person')}</th>
                <th className="px-3 py-2.5 font-medium">{t('assistant.access.col.role')}</th>
                <th className="px-3 py-2.5 font-medium">{t('assistant.access.col.team')}</th>
                <th className="px-3 py-2.5 font-medium">{t('assistant.access.col.choice')}</th>
                <th className="px-3 py-2.5 font-medium">{t('assistant.access.peopleEffective')}</th>
              </tr>
            </thead>
            <tbody>
              {pagePeople.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-neutral-500">
                    {t('assistant.access.peopleEmpty')}
                  </td>
                </tr>
              ) : (
                pagePeople.map((m) => {
                  const teamIds = m.teams.map((x) => x.id)
                  const choice = userAccessChoice(config, m.userId)
                  const inheritResult = resolveRoleTeamAccess(config, m.role, teamIds)
                  const effective = resolveEffectiveAccess(config, m.role, teamIds, m.userId)
                  const roleKey =
                    m.role === 'OWNER' || m.role === 'TENANT_ADMIN' ? m.role : 'AGENT'
                  return (
                    <tr
                      key={m.userId}
                      className="border-b border-neutral-100 last:border-b-0 dark:border-neutral-800"
                    >
                      <td className="px-3 py-2.5">
                        <span className="flex items-center gap-2.5">
                          <Avatar
                            name={m.label}
                            email={m.email ?? undefined}
                            isAdmin={m.role === 'OWNER' || m.role === 'TENANT_ADMIN'}
                          />
                          <span className="min-w-0 truncate font-medium">{m.label}</span>
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-neutral-600 dark:text-neutral-300">
                        {t(ROLE_LABELS[roleKey])}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="flex max-w-[200px] flex-wrap gap-1">
                          {m.teams.length ? (
                            m.teams.map((team) => (
                              <span
                                key={team.id}
                                className="rounded-full bg-neutral-100 px-2 py-0.5 text-body-xs dark:bg-neutral-800"
                              >
                                {team.name}
                              </span>
                            ))
                          ) : (
                            <span className="text-neutral-400">—</span>
                          )}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <select
                          className={cn(sx.control, 'min-w-[12rem]')}
                          value={choice}
                          onChange={(e) =>
                            setPersonChoice(m.userId, e.target.value as AiAccessChoice)
                          }
                          aria-label={t('assistant.access.col.choice')}
                        >
                          <option value="inherit">
                            {t('assistant.access.inheritTo', {
                              result: t(accessLabelKey(inheritResult)),
                            })}
                          </option>
                          <option value="allowed">{t('assistant.access.enabled')}</option>
                          <option value="denied">{t('assistant.access.hidden')}</option>
                        </select>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-body-xs',
                            effective === 'allowed'
                              ? 'bg-green-50 text-green-700 dark:bg-green-500/10 dark:text-green-300'
                              : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300',
                          )}
                        >
                          {t(accessLabelKey(effective))}
                        </span>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
        {peoplePages > 1 ? (
          <div className="mt-3 flex items-center justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={peoplePage <= 1}
              onClick={() => setPeoplePage((p) => Math.max(1, p - 1))}
            >
              ←
            </Button>
            <span className="text-button text-neutral-500">
              {peoplePage} / {peoplePages}
            </span>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={peoplePage >= peoplePages}
              onClick={() => setPeoplePage((p) => Math.min(peoplePages, p + 1))}
            >
              →
            </Button>
          </div>
        ) : null}
      </SettingsSection>

      <div className="flex justify-end">
        <Button type="button" onClick={() => void save()} loading={busy}>
          {t('assistant.access.save')}
        </Button>
      </div>
    </div>
  )
}
