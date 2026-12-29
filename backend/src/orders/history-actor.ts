export type HistoryActorKind = 'member' | 'shopify' | 'carrier' | 'rule' | 'system'

export type HistoryActor = {
  kind: HistoryActorKind
  name: string | null
  carrier: string | null
  rule: string | null
}

const RULE_LABEL: Record<string, string> = {
  duplicate: 'doublon',
  test_order: 'commande test',
  auto_cancel: 'annulation automatique',
  shopify_cancelled: 'annulée dans Shopify',
  ingress_stock_gate: 'stock insuffisant',
  ingress_stock_recovered: 'stock rétabli',
  import_cancelled: 'import annulé',
}

function paramsOf(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
}

export function classifyHistoryActor(input: {
  actorUserId?: string | null
  actorName?: string | null
  reason?: string | null
  reasonCode?: string | null
  reasonParams?: unknown
  source?: string | null
}): HistoryActor {
  const params = paramsOf(input.reasonParams)
  const source = String(params.changeSource ?? input.source ?? '').toLowerCase()
  const reason = (input.reason ?? '').toLowerCase()
  const code = (input.reasonCode ?? '').toLowerCase()

  if (input.actorUserId && input.actorName?.trim()) {
    return { kind: 'member', name: input.actorName.trim(), carrier: null, rule: null }
  }
  if (input.actorUserId) {
    return { kind: 'member', name: input.actorName?.trim() || null, carrier: null, rule: null }
  }

  if (
    source === 'webhook' ||
    reason.includes('shopify') ||
    reason.startsWith('external:') ||
    code === 'shopifycancelled'
  ) {
    return { kind: 'shopify', name: null, carrier: null, rule: reason.includes('cancel') ? 'shopify_cancelled' : null }
  }

  if (
    source === 'shipping' ||
    source === 'courier' ||
    source === 'carrier' ||
    code.startsWith('intigo') ||
    reason.includes('intigo') ||
    reason.includes('shipper')
  ) {
    const carrier = reason.includes('shipper') || code.includes('shipper') ? 'Shipper' : 'Intigo'
    return { kind: 'carrier', name: null, carrier, rule: null }
  }

  const ruleKey =
    (typeof params.rule === 'string' && params.rule) ||
    Object.keys(RULE_LABEL).find((key) => reason.includes(key) || code.includes(key.replace(/_/g, ''))) ||
    null
  if (source === 'system' || source === 'scheduler' || source === 'reconciliation' || ruleKey) {
    return {
      kind: 'rule',
      name: null,
      carrier: null,
      rule: ruleKey ?? 'auto',
    }
  }

  return { kind: 'system', name: null, carrier: null, rule: null }
}

export function historyRuleLabel(rule: string | null | undefined): string | null {
  if (!rule) return null
  return RULE_LABEL[rule] ?? rule
}

export function historyReasonText(
  reason: string | null | undefined,
  reasonCode: string | null | undefined,
  reasonParams?: unknown,
): string | null {
  const params = paramsOf(reasonParams)
  const detail = typeof params.changeDetail === 'string' ? params.changeDetail.trim() : ''
  const outcome = typeof params.outcome === 'string' ? params.outcome.trim() : ''
  if (detail && !/^(table|drawer|bulk|queue|system|webhook|carrier|scheduler|shipping|courier):/i.test(detail)) {
    return detail
  }
  if (outcome) return outcome
  const text = reason?.trim() || null
  if (!text) return null
  if (/^(table|drawer|bulk|queue|system|webhook|carrier|scheduler|shipping|courier):/i.test(text)) return null
  if (reasonCode === 'manualCreation' || text === 'Création manuelle') return null
  if (text === 'Shopify' || text === 'shopify') return null
  return text
}
