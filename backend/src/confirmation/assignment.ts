export type SplitMode = 'round_robin' | 'weighted' | 'confirm_rate'

export type RoutingRule = {
  kind: 'product' | 'store' | 'governorate' | 'city'
  value: string
  teamId: string
}

export type MemberStat = {
  userId: string
  online: boolean
  onLeave: boolean
  openCount: number
  assignedCount: number
  weight: number
  confirmRate: number
  /** Commandes traitées sur 24 h (base de la part d'équité). */
  handledRecent?: number
}

export function eligibleMembers(members: MemberStat[], maxOpen: number): MemberStat[] {
  return members.filter(
    (member) => member.online && !member.onLeave && member.openCount < Math.max(1, maxOpen),
  )
}

export function pickMember(
  members: MemberStat[],
  split: SplitMode,
  cursor: number,
  maxOpen: number,
): { userId: string; nextCursor: number } | null {
  const pool = eligibleMembers(members, maxOpen)
  if (pool.length === 0) return null
  if (split === 'weighted') {
    const best = pool
      .map((member) => ({ member, score: member.weight / (member.assignedCount + 1) }))
      .sort((a, b) => b.score - a.score || a.member.userId.localeCompare(b.member.userId))[0]
    return { userId: best.member.userId, nextCursor: cursor }
  }
  if (split === 'confirm_rate') {
    const best = pool
      .map((member) => ({ member, score: member.confirmRate / (member.assignedCount + 1) }))
      .sort((a, b) => b.score - a.score || a.member.userId.localeCompare(b.member.userId))[0]
    return { userId: best.member.userId, nextCursor: cursor }
  }
  const index = ((cursor % pool.length) + pool.length) % pool.length
  return { userId: pool[index].userId, nextCursor: cursor + 1 }
}

export function matchRoutingTeam(
  rules: RoutingRule[],
  order: { productIds: string[]; store: string | null; governorate: string | null; city: string | null },
): string | null {
  for (const rule of rules) {
    const needle = typeof rule?.value === 'string' ? rule.value.trim().toLowerCase() : ''
    if (!needle) continue
    if (rule.kind === 'product' && order.productIds.some((id) => id.toLowerCase().includes(needle))) {
      return rule.teamId
    }
    if (rule.kind === 'store' && (order.store ?? '').toLowerCase().includes(needle)) return rule.teamId
    if (rule.kind === 'governorate' && (order.governorate ?? '').toLowerCase() === needle) return rule.teamId
    if (rule.kind === 'city' && (order.city ?? '').toLowerCase() === needle) return rule.teamId
  }
  return null
}

export function isOfflineTooLong(since: Date, now: Date, offlineMin: number): boolean {
  return now.getTime() - since.getTime() >= Math.max(1, offlineMin) * 60_000
}

/** Agent du dernier appel abouti pour ce téléphone, s’il est encore éligible. */
export function preferredAgent(
  candidateUserIds: string[],
  previousAgentId: string | null,
  members: MemberStat[],
  maxOpen: number,
): string | null {
  if (!previousAgentId || !candidateUserIds.includes(previousAgentId)) return null
  return eligibleMembers(members, maxOpen).some((member) => member.userId === previousAgentId)
    ? previousAgentId
    : null
}

export function queueOrderForAgent(
  queueOrder: string | undefined,
  prioritize: boolean,
): 'assigned_first' | 'recent' | 'oldest' | 'priority' {
  if (queueOrder === 'recent' || queueOrder === 'oldest') return queueOrder
  return prioritize ? 'priority' : 'assigned_first'
}
