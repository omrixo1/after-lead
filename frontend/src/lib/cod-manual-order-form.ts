import { cn } from '@/lib/utils'

export type ManualOrderLineItem = {
  productKey: number | null
  title: string
  quantity: number
}

export const FALLBACK_MANUAL_ORDER_SOURCES = [
  'Instagram',
  'Facebook',
  'WhatsApp',
  'TikTok',
  'Téléphone',
] as const

export const TUNISIA_24_GOVERNORATES: string[] = [
  'Ariana',
  'Béja',
  'Ben Arous',
  'Bizerte',
  'Gabès',
  'Gafsa',
  'Jendouba',
  'Kairouan',
  'Kasserine',
  'Kébili',
  'Le Kef',
  'Mahdia',
  'Manouba',
  'Médenine',
  'Monastir',
  'Nabeul',
  'Sfax',
  'Sidi Bouzid',
  'Siliana',
  'Sousse',
  'Tataouine',
  'Tozeur',
  'Tunis',
  'Zaghouan',
].sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }))

export const manualOrderSelectClass =
  'h-10 w-full min-w-0 rounded-lg border border-input bg-card px-2.5 py-1 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-input/30'

export const manualOrderSelectClassName = cn(
  'h-10 w-full min-w-0 rounded-lg border border-input bg-card px-2.5 text-sm shadow-xs outline-none',
  'focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50',
  'dark:bg-input/30',
)

export function formatManualOrderTotalDisplay(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return ''
  return n.toLocaleString('fr-FR', {
    useGrouping: false,
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  })
}

export function parseTndFeeDraft(raw: string): number | null {
  const t = raw.trim().replace(/\s/g, '').replace(',', '.')
  if (t === '') return 0
  const n = Number.parseFloat(t)
  if (!Number.isFinite(n) || n < 0 || n > 999_999_999.999) return null
  return n
}

export function splitCustomerFullName(full: string): {
  customerFirstName?: string
  customerLastName?: string
} {
  const t = full.trim()
  if (!t) return {}
  const i = t.search(/\s/)
  if (i <= 0) {
    return { customerFirstName: t }
  }
  const first = t.slice(0, i).trim()
  const last = t.slice(i).trim()
  return {
    ...(first ? { customerFirstName: first } : {}),
    ...(last ? { customerLastName: last } : {}),
  }
}
