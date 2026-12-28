export type LeadImportSnapshot = {
  name: string
  note: string | null
  lines: unknown
}

export type UntouchedLead = {
  status: string
  attemptCount: number
  confirmedAt: Date | null
  customerName: string
  internalNote: string | null
  shippingAddress: string
  shippingCity: string
  shippingGov: string | null
  lines: unknown
  raw: unknown
}

function snapshotOf(raw: unknown): LeadImportSnapshot | null {
  if (!raw || typeof raw !== 'object') return null
  const snap = (raw as { leadImport?: LeadImportSnapshot }).leadImport
  if (!snap || typeof snap !== 'object') return null
  return snap
}

function linesKey(lines: unknown): string {
  return JSON.stringify(Array.isArray(lines) ? lines : [])
}

/** Never called and never edited since the import created the order. */
export function isUntouchedLead(order: UntouchedLead, attemptCountDb: number): boolean {
  if (order.status !== 'PENDING') return false
  if (order.confirmedAt) return false
  if ((order.attemptCount ?? 0) > 0 || attemptCountDb > 0) return false
  if ((order.shippingAddress ?? '').trim()) return false
  if ((order.shippingCity ?? '').trim()) return false
  if ((order.shippingGov ?? '').trim()) return false
  const snap = snapshotOf(order.raw)
  if (!snap) return false
  if ((order.customerName ?? '').trim() !== (snap.name ?? '').trim()) return false
  if ((order.internalNote ?? null) !== (snap.note ?? null)) return false
  if (linesKey(order.lines) !== linesKey(snap.lines)) return false
  return true
}
