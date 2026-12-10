import type { ActivityListItem } from '@/lib/activity-api'
import { frenchDe } from '@/lib/french-elision'
import { shortDate } from '@/lib/tunis-day'

type Translate = (key: string, params?: Record<string, unknown>) => string
type Changes = Record<string, { before: unknown; after: unknown }>

/** `t` returns the key itself when it is missing. */
function tryT(t: Translate, key: string, params?: Record<string, unknown>): string | null {
  const out = t(key, params)
  return out && out !== key ? out : null
}

export function changeFieldLabel(field: string, t: Translate): string {
  return tryT(t, `activity.field.${field}`) ?? field
}

export function changeValueLabel(field: string, value: unknown, t: Translate): string {
  if (value == null || value === '') return t('activity.value.empty')
  if (typeof value === 'boolean') return t(value ? 'activity.value.on' : 'activity.value.off')
  if (typeof value === 'string') return tryT(t, `activity.enum.${field}.${value}`) ?? value
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

/** « Confirmer sans colis prêt : Désactivé → Activé », one per changed field. */
export function changeSentences(changes: Changes, t: Translate): string[] {
  return Object.entries(changes).map(([field, v]) =>
    t('activity.change', {
      field: changeFieldLabel(field, t),
      before: changeValueLabel(field, v?.before, t),
      after: changeValueLabel(field, v?.after, t),
    }),
  )
}

/** The « Élément » cell: stored ref, else the name the API resolved (workspace, manifest), else the raw id. */
export function activityEntityLabel(row: Pick<ActivityListItem, 'entityLabel' | 'entityRef' | 'entityId'>): string | null {
  return row.entityLabel || row.entityRef || row.entityId || null
}

const DAY_PARAM = /^\d{4}-\d{2}-\d{2}$/

/** « Livrer plus tard » lines: days read « 14 déc. », an empty target day reads « dès que possible ». */
function scheduleParams(params: Record<string, unknown>, t: Translate): Record<string, unknown> {
  const out = { ...params }
  for (const key of ['day', 'from', 'to']) {
    const value = out[key]
    if (typeof value !== 'string') continue
    out[key] = DAY_PARAM.test(value) ? shortDate(value) : value === '' ? t('scheduledDelivery.asapShort') : value
  }
  return out
}

export function summarizeActivity(row: ActivityListItem & { changes?: Changes | null }, t: Translate): string {
  if (row.action.startsWith('settings.') && row.changes && Object.keys(row.changes).length) {
    return changeSentences(row.changes, t).join(' · ')
  }
  const raw = (row.summaryParams || {}) as Record<string, unknown>
  const params = row.action.startsWith('order.schedule.') ? scheduleParams(raw, t) : raw
  const withRef: Record<string, unknown> = {
    ...params,
    ref: row.entityRef || params.ref || row.entityLabel || row.entityId || '',
  }
  // French « de / d' » before a person name in activity copy.
  for (const [from, to] of [
    ['worker', 'ofWorker'],
    ['name', 'ofName'],
  ] as const) {
    const v = withRef[from]
    if (typeof v === 'string' && v.trim()) withRef[to] = frenchDe(v)
  }
  for (const key of [row.summaryKey, `activity.action.${row.action}`]) {
    if (!key) continue
    const translated = tryT(t, key, withRef)
    if (translated) return translated
  }
  if (row.description && row.description !== row.action) return row.description
  return row.action
}
