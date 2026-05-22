import type { AskAiConversation, AskAiConversationGroup } from '@/lib/ask-ai-types'

function startOfDay(d: Date) {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x.getTime()
}

function bucketLabel(updatedAt: string, now = new Date()): string {
  const ts = new Date(updatedAt).getTime()
  if (Number.isNaN(ts)) return 'Plus ancien'
  const today = startOfDay(now)
  const day = startOfDay(new Date(ts))
  const diffDays = Math.round((today - day) / 86_400_000)
  if (diffDays === 0) return "Aujourd'hui"
  if (diffDays === 1) return 'Hier'
  if (diffDays <= 7) return '7 derniers jours'
  if (diffDays <= 30) return '30 derniers jours'
  return 'Plus ancien'
}

const BUCKET_ORDER = [
  "Aujourd'hui",
  'Hier',
  '7 derniers jours',
  '30 derniers jours',
  'Plus ancien',
] as const

export function groupAskAiConversations(
  conversations: AskAiConversation[],
): AskAiConversationGroup[] {
  const sorted = [...conversations].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  )
  const map = new Map<string, AskAiConversation[]>()
  for (const c of sorted) {
    const label = bucketLabel(c.updatedAt)
    const list = map.get(label) ?? []
    list.push(c)
    map.set(label, list)
  }
  return BUCKET_ORDER.filter((label) => map.has(label)).map((label) => ({
    label,
    conversations: map.get(label) ?? [],
  }))
}
