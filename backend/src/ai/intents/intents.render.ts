import type { IntentRenderType } from './intents.types'
import { formatMoneyTN, formatRatePct } from './intents.format'

function asRows(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) {
    return data.filter((r) => r && typeof r === 'object') as Record<
      string,
      unknown
    >[]
  }
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>
    for (const key of ['rows', 'items', 'orders', 'products', 'agents', 'list']) {
      if (Array.isArray(obj[key])) return asRows(obj[key])
    }
  }
  return []
}

function cell(v: unknown): string {
  if (v == null) return '—'
  if (typeof v === 'number') {
    if (Math.abs(v) <= 1 && v !== 0) return formatRatePct(v)
    if (Math.abs(v) >= 100) return formatMoneyTN(v).replace(' TND', '')
    return String(v)
  }
  return String(v)
}

export function renderBlock(
  type: IntentRenderType,
  data: unknown,
  _locale: 'fr' | 'en' | 'ar' = 'fr',
): string {
  const rows = asRows(data)
  if (!rows.length) return ''

  switch (type) {
    case 'bar_list': {
      const lines = rows.slice(0, 24).map((r) => {
        const label = String(
          r.label ?? r.name ?? r.governorate ?? r.reason ?? r.id ?? '—',
        )
        const value = r.value ?? r.count ?? r.orders ?? r.share ?? r.rate
        return `- **${label}** — ${cell(value)}`
      })
      return lines.join('\n')
    }
    case 'order_list': {
      const lines = rows.slice(0, 20).map((r) => {
        const ref = String(r.externalNumber ?? r.ref ?? r.id ?? '—')
        const status = r.status ? ` · ${r.status}` : ''
        const name = r.customerName ? ` · ${r.customerName}` : ''
        return `- [[order:${r.id ?? ref}:${ref}]]${status}${name}`
      })
      return lines.join('\n')
    }
    case 'product_list': {
      const lines = rows.slice(0, 20).map((r) => {
        const name = String(r.name ?? r.sku ?? r.title ?? r.id ?? '—')
        const stock = r.available ?? r.qty ?? r.stock
        const id = String(r.id ?? r.productId ?? name)
        return `- [[product:${id}:${name}]]${stock != null ? ` — stock ${cell(stock)}` : ''}`
      })
      return lines.join('\n')
    }
    case 'agent_table': {
      const header = '| Agent | Confirmées | Livrées | Taux |\n| --- | ---: | ---: | ---: |'
      const body = rows.slice(0, 20).map((r) => {
        const name = String(r.name ?? r.agentName ?? r.userId ?? '—')
        const conf = cell(r.confirmed ?? r.confirmedCount ?? '—')
        const del = cell(r.delivered ?? r.deliveredCount ?? '—')
        const rate = cell(
          r.deliveredOfConfirmedRate ?? r.rate ?? r.confirmationRate ?? '—',
        )
        return `| ${name} | ${conf} | ${del} | ${rate} |`
      })
      return [header, ...body].join('\n')
    }
    case 'table':
    default: {
      const keys = Object.keys(rows[0]).filter((k) => k !== 'id').slice(0, 5)
      const header =
        `| ${keys.join(' | ')} |\n| ${keys.map(() => '---').join(' | ')} |`
      const body = rows.slice(0, 15).map((r) =>
        `| ${keys.map((k) => cell(r[k])).join(' | ')} |`,
      )
      return [header, ...body].join('\n')
    }
  }
}
