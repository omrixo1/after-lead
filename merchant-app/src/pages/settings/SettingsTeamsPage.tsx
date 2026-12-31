import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { MoreHorizontal, Search } from 'lucide-react'

import { canManageTeam } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useConfirm } from '@afterlead/ui'
import { deleteWorkTeam, fetchWorkTeamsDetailed, type WorkTeamDetailed } from '@/lib/team-api'
import { useI18n } from '@/lib/i18n'
import { useMyAccess } from '@/lib/use-my-access'
import { matchingPreset, visibleModules } from '@/lib/team-editor'
import {
  permissionModuleLabelKey,
  permissionPresetLabelKey,
  persistPermissionKeys,
} from '@/lib/team-permissions'
import { cn } from '@/lib/utils'
import {
  SettingsAddButton,
  SettingsReadonlyBanner,
  SettingsSection,
  sx,
} from '@/pages/settings/settings-ui'
import { SettingsTeamCardsSkeleton } from '@/pages/settings/settings-page-skeleton'
import { Avatar } from '@/pages/settings/SettingsUsersPage'

export function SettingsTeamsPage() {
  const navigate = useNavigate()
  const { token, user } = useAuth()
  const { t } = useI18n()
  const { can: canPerm } = useMyAccess(token)
  const manage = canManageTeam(user) || canPerm('settings.users')
  const [teams, setTeams] = useState<WorkTeamDetailed[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const confirm = useConfirm()

  async function reload() {
    if (!token) return
    const teamsRes = await fetchWorkTeamsDetailed(token)
    setTeams(teamsRes.teams)
  }

  useEffect(() => {
    if (!token) return
    setLoading(true)
    reload()
      .catch((err) => setError(err instanceof Error ? err.message : t('common.error')))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const filtered = useMemo(
    () => teams.filter((team) => team.name.toLowerCase().includes(query.trim().toLowerCase())),
    [teams, query],
  )

  if (!manage) {
    return (
      <div className={sx.page}>
        <SettingsReadonlyBanner />
      </div>
    )
  }
  return (
    <div className="flex flex-col">
      {error ? (
        <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-body-md text-red-800">{error}</p>
      ) : null}

      <SettingsSection span="2" title={t('settings.teams.title')} tip={t('settings.teams.desc')}>
        <div>
          <SettingsAddButton onClick={() => navigate('/app/settings/equipe/teams/new')}>
            {t('settings.teams.create')}
          </SettingsAddButton>
        </div>
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="search"
            name="app-search"
            autoComplete="off"
            className={cn(sx.control, 'ps-9')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('settings.teams.searchPlaceholder')}
            aria-label={t('settings.teams.searchLabel')}
          />
        </div>

        {loading ? (
          <SettingsTeamCardsSkeleton />
        ) : filtered.length === 0 ? (
          <p className="text-body-sm text-neutral-400">{t('settings.teams.empty')}</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {filtered.map((team) => {
              const keys = persistPermissionKeys(team.permissions)
              const preset = matchingPreset(keys)
              const modules = visibleModules(new Set(keys))
              return (
                <button
                  key={team.id}
                  type="button"
                  className={cn(sx.section, 'p-4 text-left hover:border-neutral-300')}
                  onClick={() => navigate(`/app/settings/equipe/teams/${team.id}`)}
                >
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{team.name}</p>
                      <p className="mt-0.5 text-body-xs text-neutral-500">
                        {preset ? t(permissionPresetLabelKey(preset)) : t('settings.teams.editor.custom')}
                      </p>
                    </div>
                    <span className="flex -space-x-1.5">
                      {team.members.slice(0, 5).map((member) => (
                        <Avatar key={member.id} size="sm" name={member.fullName ?? member.email} email={member.email} />
                      ))}
                    </span>
                    <span onClick={(event) => event.stopPropagation()}>
                      <DropdownMenu open={menuFor === team.id} onOpenChange={(next) => setMenuFor(next ? team.id : null)}>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t('settings.teams.actionsFor', { name: team.name })}
                          >
                            <MoreHorizontal className="size-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                          <DropdownMenuItem
                            onSelect={() => {
                              setMenuFor(null)
                              navigate(`/app/settings/equipe/teams/${team.id}`)
                            }}
                          >
                            {t('common.edit')}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={async () => {
                              setMenuFor(null)
                              if (!token) return
                              if (
                                !(await confirm({
                                  title: t('settings.teams.deleteTitle', { name: team.name }),
                                  description: t('settings.teams.deleteConfirm', { name: team.name }),
                                  tone: 'danger',
                                  confirmLabel: t('common.delete'),
                                  cancelLabel: t('common.cancel'),
                                }))
                              )
                                return
                              await deleteWorkTeam(token, team.id)
                              await reload()
                            }}
                          >
                            {t('common.delete')}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1">
                    {modules.map((moduleId) => (
                      <span key={moduleId} className="rounded-full bg-neutral-100 px-2 py-0.5 text-body-xs dark:bg-neutral-800">
                        {t(permissionModuleLabelKey(moduleId))}
                      </span>
                    ))}
                    {modules.length === 0 ? <span className="text-neutral-400">{t('settings.teams.none')}</span> : null}
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </SettingsSection>
    </div>
  )
}
