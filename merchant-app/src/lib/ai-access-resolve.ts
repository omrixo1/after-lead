import type { AiAccessConfig } from '@/lib/ask-ai-api'

export type AiAccessFlag = 'allowed' | 'denied'
/** Person-level choice: inherit role (+ team), or force. */
export type AiAccessChoice = 'inherit' | AiAccessFlag

export function aiRoleKey(role: string): 'OWNER' | 'TENANT_ADMIN' | 'AGENT' {
  const r = role.toUpperCase()
  if (r === 'OWNER') return 'OWNER'
  if (r === 'TENANT_ADMIN') return 'TENANT_ADMIN'
  return 'AGENT'
}

/** Role → team (any deny wins) → user override. Same order as the API. */
export function resolveEffectiveAccess(
  config: AiAccessConfig,
  role: string,
  teamIds: string[],
  userId: string,
): AiAccessFlag {
  const rk = aiRoleKey(role)
  let access: AiAccessFlag = config.roles[rk]?.access ?? 'denied'
  const teamOverrides = teamIds.map((id) => config.teams[id]).filter(Boolean)
  if (teamOverrides.length) {
    if (teamOverrides.some((o) => o?.access === 'denied')) access = 'denied'
    else if (teamOverrides.some((o) => o?.access === 'allowed')) access = 'allowed'
  }
  const userOverride = config.users[userId]
  if (userOverride?.access === 'allowed' || userOverride?.access === 'denied') {
    access = userOverride.access
  }
  return access
}

/** Access from role + teams only (what « Selon le rôle » would resolve to). */
export function resolveRoleTeamAccess(
  config: AiAccessConfig,
  role: string,
  teamIds: string[],
): AiAccessFlag {
  const rk = aiRoleKey(role)
  let access: AiAccessFlag = config.roles[rk]?.access ?? 'denied'
  const teamOverrides = teamIds.map((id) => config.teams[id]).filter(Boolean)
  if (teamOverrides.length) {
    if (teamOverrides.some((o) => o?.access === 'denied')) access = 'denied'
    else if (teamOverrides.some((o) => o?.access === 'allowed')) access = 'allowed'
  }
  return access
}

export function userAccessChoice(
  config: AiAccessConfig,
  userId: string,
): AiAccessChoice {
  const ov = config.users[userId]?.access
  if (ov === 'allowed' || ov === 'denied') return ov
  return 'inherit'
}

export function setUserAccessChoice(
  config: AiAccessConfig,
  userId: string,
  choice: AiAccessChoice,
): AiAccessConfig {
  const users = { ...config.users }
  if (choice === 'inherit') delete users[userId]
  else users[userId] = { access: choice }
  return { ...config, users }
}
