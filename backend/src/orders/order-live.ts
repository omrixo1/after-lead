import { Prisma } from '@prisma/client'

/** Tag set on untouched leads when an import is undone. Hidden from every live order surface. */
export const IMPORT_CANCELLED_TAG = 'import_cancelled'

export const IMPORT_CANCEL_REASON = 'import annulé'

export const LEAD_IMPORT_RESTORE_MS = 7 * 24 * 60 * 60 * 1000

export function liveOrderWhere(): Prisma.OrderWhereInput {
  return { NOT: { tags: { has: IMPORT_CANCELLED_TAG } } }
}

export function isImportCancelled(tags: string[] | null | undefined): boolean {
  return Array.isArray(tags) && tags.includes(IMPORT_CANCELLED_TAG)
}

function tagsCol(alias: string): Prisma.Sql {
  return alias
    ? Prisma.raw(`COALESCE("${alias}".tags, ARRAY[]::text[])`)
    : Prisma.raw(`COALESCE(tags, ARRAY[]::text[])`)
}

/** SQL predicate without a leading AND (for arrays joined with AND). */
export function liveOrderPredSql(alias = 'o'): Prisma.Sql {
  return Prisma.sql`NOT (${tagsCol(alias)} @> ARRAY[${IMPORT_CANCELLED_TAG}]::text[])`
}

/** SQL fragment: drop orders hidden by an undone lead import. */
export function liveOrderSql(alias = 'o'): Prisma.Sql {
  return Prisma.sql`AND ${liveOrderPredSql(alias)}`
}

/** Same predicate for `$queryRawUnsafe` strings (alias `o`). */
export const LIVE_ORDER_SQL_O = `AND NOT (COALESCE(o.tags, ARRAY[]::text[]) @> ARRAY['${IMPORT_CANCELLED_TAG}']::text[])`

export type ImportCancelMeta = { at: string; reason: string }

export function importCancelOf(raw: unknown): ImportCancelMeta | null {
  if (!raw || typeof raw !== 'object') return null
  const meta = (raw as { importCancel?: ImportCancelMeta }).importCancel
  if (!meta || typeof meta !== 'object' || typeof meta.at !== 'string') return null
  return { at: meta.at, reason: typeof meta.reason === 'string' ? meta.reason : IMPORT_CANCEL_REASON }
}

export function withImportCancel(raw: unknown, at: Date): Prisma.InputJsonValue {
  const base = raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...(raw as Record<string, unknown>) } : {}
  return {
    ...base,
    importCancel: { at: at.toISOString(), reason: IMPORT_CANCEL_REASON },
  } as Prisma.InputJsonValue
}

export function withoutImportCancel(raw: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return Prisma.JsonNull
  const next = { ...(raw as Record<string, unknown>) }
  delete next.importCancel
  return next as Prisma.InputJsonValue
}
