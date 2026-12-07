export type TenantArchiveMeta = {
  archivedAt: string
  mergedIntoTenantId: string
  mergedIntoSlug: string
}

export function readTenantArchiveMeta(appearanceDefaults: unknown): TenantArchiveMeta | null {
  if (!appearanceDefaults || typeof appearanceDefaults !== 'object' || Array.isArray(appearanceDefaults)) {
    return null
  }
  const obj = appearanceDefaults as Record<string, unknown>
  if (typeof obj.archivedAt !== 'string' || !obj.archivedAt.trim()) return null
  return {
    archivedAt: obj.archivedAt.trim(),
    mergedIntoTenantId: typeof obj.mergedIntoTenantId === 'string' ? obj.mergedIntoTenantId : '',
    mergedIntoSlug: typeof obj.mergedIntoSlug === 'string' ? obj.mergedIntoSlug : '',
  }
}

export function isTenantArchived(appearanceDefaults: unknown): boolean {
  return readTenantArchiveMeta(appearanceDefaults) !== null
}

export function withTenantArchiveMeta(
  appearanceDefaults: unknown,
  meta: TenantArchiveMeta,
): Record<string, unknown> {
  const base =
    appearanceDefaults && typeof appearanceDefaults === 'object' && !Array.isArray(appearanceDefaults)
      ? { ...(appearanceDefaults as Record<string, unknown>) }
      : {}
  return {
    ...base,
    archivedAt: meta.archivedAt,
    mergedIntoTenantId: meta.mergedIntoTenantId,
    mergedIntoSlug: meta.mergedIntoSlug,
  }
}
