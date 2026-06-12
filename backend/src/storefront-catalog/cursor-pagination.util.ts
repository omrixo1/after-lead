export type UpdatedAtIdCursor = { updatedAt: Date; id: string }

export function decodeUpdatedAtIdCursor(raw: string | undefined): UpdatedAtIdCursor | null {
  if (!raw?.trim()) return null
  try {
    const parsed = JSON.parse(
      Buffer.from(raw.trim(), 'base64url').toString('utf8'),
    ) as { updatedAt?: string; id?: string }
    if (!parsed?.updatedAt || !parsed?.id) return null
    const d = new Date(parsed.updatedAt)
    if (Number.isNaN(d.getTime())) return null
    return { updatedAt: d, id: parsed.id }
  } catch {
    return null
  }
}

export function encodeUpdatedAtIdCursor(row: UpdatedAtIdCursor): string {
  return Buffer.from(
    JSON.stringify({ updatedAt: row.updatedAt.toISOString(), id: row.id }),
    'utf8',
  ).toString('base64url')
}

export function cursorWhereDesc(cursor: UpdatedAtIdCursor | null) {
  if (!cursor) return {}
  return {
    OR: [
      { updatedAt: { lt: cursor.updatedAt } },
      { updatedAt: cursor.updatedAt, id: { lt: cursor.id } },
    ],
  }
}

export type DesignationIdCursor = { designation: string; id: string }

export function decodeDesignationIdCursor(raw: string | undefined): DesignationIdCursor | null {
  if (!raw?.trim()) return null
  try {
    const parsed = JSON.parse(
      Buffer.from(raw.trim(), 'base64url').toString('utf8'),
    ) as { designation?: string; id?: string }
    if (!parsed?.designation || !parsed?.id) return null
    return { designation: parsed.designation, id: parsed.id }
  } catch {
    return null
  }
}

export function encodeDesignationIdCursor(row: DesignationIdCursor): string {
  return Buffer.from(
    JSON.stringify({ designation: row.designation, id: row.id }),
    'utf8',
  ).toString('base64url')
}

/** Pagination asc designation → curseur « après » la dernière ligne. */
export function cursorWhereAscDesignation(cursor: DesignationIdCursor | null) {
  if (!cursor) return {}
  return {
    OR: [
      { designation: { gt: cursor.designation } },
      { designation: cursor.designation, id: { gt: cursor.id } },
    ],
  }
}
