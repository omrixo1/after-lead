import type { MessageKey } from '@/lib/i18n'

/** Union of Prisma `PickTaskStatus` and `PutawayTaskStatus`. */
const TASK_STATUSES = ['OPEN', 'IN_PROGRESS', 'DONE', 'SHORT', 'CANCELLED'] as const
type WmsTaskStatus = (typeof TASK_STATUSES)[number]
const KNOWN = new Set<string>(TASK_STATUSES)

type T = (key: MessageKey, vars?: Record<string, string | number>) => string

export function wmsTaskStatusLabel(t: T, status: string): string {
  return KNOWN.has(status) ? t(`wms.st.status.${status as WmsTaskStatus}`) : status
}

const PUTAWAY_SOURCES = new Set(['RECEPTION', 'RETURN_IN'])

export function putawaySourceLabel(t: T, sourceType: string | null | undefined): string {
  const s = sourceType ?? 'RECEPTION'
  return PUTAWAY_SOURCES.has(s) ? t(`wms.st.putaway.source.${s as 'RECEPTION' | 'RETURN_IN'}`) : s
}
