import type { StatusTone } from '@/components/data-table'
import type { MessageKey } from '@/lib/i18n'

export const ORDER_SLUGS: Array<{ id: string; key: MessageKey }> = [
  { id: 'all', key: 'orders.allCmd' },
  { id: 'abandoned', key: 'orders.abandoned' },
  { id: 'pending', key: 'orders.pending' },
  { id: 'confirmed', key: 'orders.confirmed' },
  { id: 'stock', key: 'orders.stock' },
  { id: 'ready', key: 'orders.ready' },
  { id: 'attempt', key: 'orders.attempt' },
  { id: 'shipped', key: 'orders.shipped' },
  { id: 'inDelivery', key: 'orders.inDeliveryNow' },
  { id: 'underDelivery', key: 'orders.inDelivery' },
  { id: 'delivered', key: 'orders.delivered' },
  { id: 'returnPending', key: 'orders.returnPending' },
  { id: 'cancelled', key: 'orders.cancelled' },
  { id: 'returnReceived', key: 'orders.returnReceived' },
  { id: 'paid', key: 'orders.paidTab' },
  { id: 'unimportant', key: 'orders.unimportant' },
]

export const STEP_COLORS: StatusTone[] = [
  'slate',
  'amber',
  'blue',
  'violet',
  'indigo',
  'sky',
  'cyan',
  'teal',
  'green',
  'red',
  'orange',
  'rose',
  'stone',
]

export type OrderStep = {
  id: string
  name: string
  labelKey?: MessageKey
  slug: string
  color: StatusTone
  code: string
  active: boolean
  accounting: boolean
  isDefault: boolean
  cancellation: boolean
}

const STORAGE_KEY = 'erp-order-steps'

export const DEFAULT_STEPS: OrderStep[] = [
  { id: 'all', name: 'Toutes les CMD', labelKey: 'orders.allCmd', slug: 'all', color: 'stone', code: 'TO', active: true, accounting: false, isDefault: false, cancellation: false },
  { id: 'abandoned', name: 'Panier abandonné', labelKey: 'orders.abandoned', slug: 'abandoned', color: 'slate', code: 'AB', active: false, accounting: false, isDefault: false, cancellation: false },
  { id: 'pending', name: 'En attente', labelKey: 'orders.pending', slug: 'pending', color: 'amber', code: 'EN', active: true, accounting: true, isDefault: true, cancellation: false },
  { id: 'confirmed', name: 'Confirmées', labelKey: 'orders.confirmed', slug: 'confirmed', color: 'blue', code: 'CO', active: true, accounting: true, isDefault: false, cancellation: false },
  { id: 'stock', name: 'En attente du stock', labelKey: 'orders.stock', slug: 'stock', color: 'violet', code: 'ES', active: true, accounting: false, isDefault: false, cancellation: false },
  { id: 'ready', name: 'Prêt à expédier', labelKey: 'orders.ready', slug: 'ready', color: 'indigo', code: 'PR', active: true, accounting: true, isDefault: false, cancellation: false },
  { id: 'attempt', name: 'Nouvelle tentative', labelKey: 'orders.attempt', slug: 'attempt', color: 'violet', code: 'NT', active: true, accounting: true, isDefault: false, cancellation: false },
  { id: 'shipped', name: 'Expédiées', labelKey: 'orders.shipped', slug: 'shipped', color: 'sky', code: 'EX', active: true, accounting: true, isDefault: false, cancellation: false },
  { id: 'underDelivery', name: 'En cours de livraison', labelKey: 'orders.inDelivery', slug: 'underDelivery', color: 'teal', code: 'EL', active: true, accounting: false, isDefault: false, cancellation: false },
  { id: 'delivered', name: 'Livrées', labelKey: 'orders.delivered', slug: 'delivered', color: 'green', code: 'LI', active: true, accounting: true, isDefault: false, cancellation: false },
  { id: 'packing', name: 'En préparation', labelKey: 'orders.packing', slug: 'packing', color: 'indigo', code: 'EP', active: true, accounting: true, isDefault: false, cancellation: false },
  { id: 'deliveryFailed', name: 'Échec livraison', labelKey: 'orders.deliveryFailed', slug: 'deliveryFailed', color: 'red', code: 'EL', active: true, accounting: false, isDefault: false, cancellation: false },
  { id: 'returnPending', name: 'Retour en cours', labelKey: 'orders.returnPending', slug: 'returnPending', color: 'rose', code: 'RN', active: true, accounting: false, isDefault: false, cancellation: true },
  { id: 'cancelled', name: 'Annulées', labelKey: 'orders.cancelled', slug: 'cancelled', color: 'red', code: 'AN', active: true, accounting: false, isDefault: false, cancellation: true },
  { id: 'returnReceived', name: 'Retournée', labelKey: 'orders.returnReceived', slug: 'returnReceived', color: 'orange', code: 'RR', active: true, accounting: false, isDefault: false, cancellation: true },
  { id: 'paid', name: 'Payées', labelKey: 'orders.paidTab', slug: 'paid', color: 'green', code: 'PY', active: true, accounting: true, isDefault: false, cancellation: false },
  { id: 'unreachable', name: 'Injoignables', labelKey: 'orders.unreachable', slug: 'unreachable', color: 'stone', code: 'IN', active: true, accounting: false, isDefault: false, cancellation: false },
]

const SLUG_IDS = new Set(ORDER_SLUGS.map((item) => item.id))
const COLOR_IDS = new Set<string>(STEP_COLORS)
const LABEL_KEYS = new Set<string>(DEFAULT_STEPS.map((step) => step.labelKey).filter((key): key is MessageKey => Boolean(key)))

function sanitize(value: unknown): OrderStep[] | null {
  if (!Array.isArray(value) || value.length === 0) return null
  const steps: OrderStep[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') return null
    const row = item as Partial<OrderStep>
    if (typeof row.id !== 'string' || !row.id.trim()) return null
    if (typeof row.name !== 'string') return null
    if (typeof row.slug !== 'string' || !SLUG_IDS.has(row.slug)) return null
    if (typeof row.color !== 'string' || !COLOR_IDS.has(row.color)) return null
    steps.push({
      id: row.id,
      name: row.name,
      labelKey: typeof row.labelKey === 'string' && LABEL_KEYS.has(row.labelKey) ? (row.labelKey as MessageKey) : undefined,
      slug: row.slug,
      color: row.color as StatusTone,
      code: typeof row.code === 'string' && row.code.trim() ? row.code.trim().slice(0, 2).toUpperCase() : 'ET',
      active: Boolean(row.active),
      accounting: Boolean(row.accounting),
      isDefault: Boolean(row.isDefault),
      cancellation: Boolean(row.cancellation),
    })
  }
  let seenDefault = false
  return steps.map((step) => {
    if (!step.isDefault || seenDefault) return { ...step, isDefault: false }
    seenDefault = true
    return step
  })
}

function readStored(): OrderStep[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_STEPS
    return sanitize(JSON.parse(raw)) ?? DEFAULT_STEPS
  } catch {
    return DEFAULT_STEPS
  }
}

let steps = readStored()
const listeners = new Set<() => void>()

export function getOrderSteps() {
  return steps
}

export function subscribeOrderSteps(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function saveOrderSteps(next: OrderStep[]) {
  const clean = sanitize(next) ?? DEFAULT_STEPS
  steps = clean
  localStorage.setItem(STORAGE_KEY, JSON.stringify(clean))
  listeners.forEach((listener) => listener())
}

export function stepLabel(step: OrderStep | undefined, translate: (key: MessageKey) => string, fallback = '') {
  if (!step) return fallback
  return step.labelKey ? translate(step.labelKey) : step.name || fallback
}
