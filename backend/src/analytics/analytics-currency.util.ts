export type CurrencyBreakdownRow = {
  currency: string
  orderCount: number
  leadsValue: number
  deliveredRevenue: number
}

export function buildCurrencyBreakdown(
  rows: Array<{ currency: string | null; _count: { _all: number }; _sum: { totalPrice: number | null } }>,
): CurrencyBreakdownRow[] {
  const map = new Map<string, CurrencyBreakdownRow>()
  for (const row of rows) {
    const currency = (row.currency ?? 'TND').trim().toUpperCase() || 'TND'
    const prev = map.get(currency) ?? {
      currency,
      orderCount: 0,
      leadsValue: 0,
      deliveredRevenue: 0,
    }
    prev.orderCount += row._count._all
    prev.leadsValue += Number(row._sum.totalPrice ?? 0)
    map.set(currency, prev)
  }
  return [...map.values()].sort((a, b) => b.leadsValue - a.leadsValue)
}

export function mergeDeliveredByCurrency(
  breakdown: CurrencyBreakdownRow[],
  deliveredRows: Array<{ currency: string | null; _sum: { totalPrice: number | null } }>,
): CurrencyBreakdownRow[] {
  const map = new Map(breakdown.map((r) => [r.currency, { ...r }]))
  for (const row of deliveredRows) {
    const currency = (row.currency ?? 'TND').trim().toUpperCase() || 'TND'
    const prev = map.get(currency) ?? {
      currency,
      orderCount: 0,
      leadsValue: 0,
      deliveredRevenue: 0,
    }
    prev.deliveredRevenue += Number(row._sum.totalPrice ?? 0)
    map.set(currency, prev)
  }
  return [...map.values()].sort((a, b) => b.leadsValue - a.leadsValue)
}

export function buildAnalyticsWarnings(args: {
  revenueCurrencies: string[]
  adSpendCurrency: string | null
  adSpend: number
  totalLeads: number
  deliveredOrders: number
  unitsSold: number
  periodDays: number
  reportingCurrency?: 'USD' | 'TND'
  unconvertedOrderCount?: number
  cogsUnreliable?: boolean
}): string[] {
  const warnings: string[] = []

  if ((args.unconvertedOrderCount ?? 0) > 0) {
    warnings.push(
      `${args.unconvertedOrderCount} commande(s) sans montant normalisé en ${args.reportingCurrency ?? 'devise cible'} — resynchronisez Shopify ou attendez la prochaine ingestion.`,
    )
  }

  if (
    !args.reportingCurrency &&
    args.revenueCurrencies.length > 1
  ) {
    warnings.push(
      `Revenus multi-devises sources (${args.revenueCurrencies.join(', ')}). Sélectionnez USD ou TND pour agréger correctement.`,
    )
  }

  if (args.deliveredOrders > 0 && args.unitsSold > args.deliveredOrders * 3) {
    warnings.push(
      'COGS (unités sorties stock) semble désaligné avec les commandes livrées — vérifier les mouvements inventaire.',
    )
  }

  if (args.periodDays > 0 && args.periodDays < 7 && args.totalLeads < 30) {
    warnings.push(
      'Période courte ou faible volume : les taux (%) et tendances sont instables.',
    )
  }

  if (args.cogsUnreliable) {
    warnings.push(
      'COGS indisponible ou nul malgré des livraisons — marge brute % et BE ROAS masqués. Vérifiez les sorties stock (OUTBOUND).',
    )
  }

  return warnings
}
