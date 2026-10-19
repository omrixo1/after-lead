import { useEffect, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import { fetchTeam, type TeamMember } from '@/lib/team-api'
import { createWorkTeam, deleteWorkTeam, fetchWorkTeams, updateWorkTeam, type WorkTeam } from '@/lib/workflow-api'
import { cn } from '@/lib/utils'
import { SettingsSection, sx } from '@/pages/settings/settings-ui'

export function WorkTeamsSection() {
  const { token } = useAuth()
  const [teams, setTeams] = useState<WorkTeam[]>([])
  const [members, setMembers] = useState<TeamMember[]>([])
  const [name, setName] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)

  async function reload() {
    if (!token) return
    const [teamRes, people] = await Promise.all([fetchWorkTeams(token), fetchTeam(token)])
    setTeams(teamRes.teams)
    setMembers(people.members.filter((member) => !member.disabledAt))
  }

  useEffect(() => {
    void reload().catch((err) => setError(err instanceof Error ? err.message : 'Erreur'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  return (
    <SettingsSection
      title="Équipes"
      description="Confirmation, préparation, livraison, suivi, OPS. L’accès aux étapes du workflow se règle par équipe."
    >
      {error ? <p className="mb-2 text-[13px] text-red-700">{error}</p> : null}
      <ul className="mb-4 divide-y divide-neutral-200 dark:divide-neutral-700">
        {teams.length === 0 ? <li className="py-3 text-[13px] text-neutral-500">Aucune équipe.</li> : null}
        {teams.map((team) => (
          <li key={team.id} className="py-2.5 text-[13px]">
            <div className="flex items-start justify-between gap-3">
              <div className="font-medium">{team.name}</div>
              <button
                type="button"
                className={sx.btnSecondary}
                onClick={() => token && void deleteWorkTeam(token, team.id).then(() => reload())}
              >
                Supprimer
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {members.map((member) => {
                const active = team.members.some((row) => row.userId === member.user.id)
                return (
                  <button
                    key={member.id}
                    type="button"
                    className={cn(
                      'rounded-full border px-2 py-0.5 text-[12px]',
                      active ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200',
                    )}
                    onClick={() => {
                      if (!token) return
                      const userIds = active
                        ? team.members.map((row) => row.userId).filter((id) => id !== member.user.id)
                        : [...team.members.map((row) => row.userId), member.user.id]
                      void updateWorkTeam(token, team.id, { userIds }).then(() => reload())
                    }}
                  >
                    {member.user.fullName || member.user.email}
                  </button>
                )
              })}
            </div>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-2 rounded-lg border border-neutral-200 p-3 dark:border-neutral-700">
        <input
          className={sx.control}
          placeholder="Nom de l’équipe"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          {members.map((member) => {
            const active = picked.includes(member.user.id)
            return (
              <button
                key={member.id}
                type="button"
                className={cn(
                  'rounded-full border px-2.5 py-1 text-[12px]',
                  active ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200',
                )}
                onClick={() =>
                  setPicked((prev) =>
                    active ? prev.filter((id) => id !== member.user.id) : [...prev, member.user.id],
                  )
                }
              >
                {member.user.fullName || member.user.email}
              </button>
            )
          })}
        </div>
        <button
          type="button"
          className={cn(sx.btnPrimary, 'self-start')}
          disabled={!name.trim()}
          onClick={() => {
            if (!token) return
            void createWorkTeam(token, name.trim(), picked).then(() => {
              setName('')
              setPicked([])
              return reload()
            })
          }}
        >
          Créer l’équipe
        </button>
      </div>
    </SettingsSection>
  )
}
