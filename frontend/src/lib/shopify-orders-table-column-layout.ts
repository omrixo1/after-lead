import { useCallback, useMemo, useRef, useState } from 'react'

export type ShopifyOrdersColumnId =
  | 'order'
  | 'client'
  | 'source'
  | 'financial'
  | 'fulfillment'
  | 'total'
  | 'qty'
  | 'created'
  | 'admin'

export const SHOPIFY_ORDERS_COLUMN_ORDER_DEFAULT: ShopifyOrdersColumnId[] = [
  'order',
  'client',
  'financial',
  'fulfillment',
  'total',
  'qty',
  'source',
  'created',
  'admin',
]

export const SHOPIFY_ORDERS_COLUMN_META: Record<
  ShopifyOrdersColumnId,
  { label: string; defaultWidth: number; minWidth: number; maxWidth: number }
> = {
  order: { label: 'Commande', defaultWidth: 88, minWidth: 56, maxWidth: 140 },
  client: { label: 'Client', defaultWidth: 168, minWidth: 120, maxWidth: 360 },
  source: { label: 'Source', defaultWidth: 112, minWidth: 80, maxWidth: 220 },
  financial: { label: 'Paiement', defaultWidth: 120, minWidth: 88, maxWidth: 200 },
  fulfillment: { label: 'Livraison', defaultWidth: 112, minWidth: 88, maxWidth: 200 },
  total: { label: 'Total', defaultWidth: 104, minWidth: 80, maxWidth: 160 },
  qty: { label: 'Qté', defaultWidth: 56, minWidth: 44, maxWidth: 80 },
  created: { label: 'Créée', defaultWidth: 120, minWidth: 96, maxWidth: 200 },
  admin: { label: 'Détails', defaultWidth: 108, minWidth: 88, maxWidth: 140 },
}

const STORAGE_KEY = 'erp_shopify_orders_table_columns_v1'

type StoredLayout = {
  order?: ShopifyOrdersColumnId[]
  widths?: Partial<Record<ShopifyOrdersColumnId, number>>
  hidden?: ShopifyOrdersColumnId[]
}

function loadStored(): StoredLayout {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    return JSON.parse(raw) as StoredLayout
  } catch {
    return {}
  }
}

function persist(
  order: ShopifyOrdersColumnId[],
  widths: Partial<Record<ShopifyOrdersColumnId, number>>,
  hidden: ShopifyOrdersColumnId[],
) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ order, widths, hidden }))
  } catch {
    // ignore
  }
}

function normalizeHidden(raw: unknown): ShopifyOrdersColumnId[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<ShopifyOrdersColumnId>()
  const out: ShopifyOrdersColumnId[] = []
  for (const x of raw) {
    if (typeof x !== 'string') continue
    const id = x as ShopifyOrdersColumnId
    if (!SHOPIFY_ORDERS_COLUMN_ORDER_DEFAULT.includes(id) || seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  const visible = SHOPIFY_ORDERS_COLUMN_ORDER_DEFAULT.length - out.length
  if (visible < 1) return []
  return out
}

function normalizeOrder(raw: unknown): ShopifyOrdersColumnId[] {
  const base = [...SHOPIFY_ORDERS_COLUMN_ORDER_DEFAULT]
  if (!Array.isArray(raw)) return base
  const seen = new Set<ShopifyOrdersColumnId>()
  const out: ShopifyOrdersColumnId[] = []
  for (const x of raw) {
    if (typeof x !== 'string') continue
    const id = x as ShopifyOrdersColumnId
    if (!base.includes(id) || seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  for (const id of base) {
    if (!seen.has(id)) out.push(id)
  }
  // Migration path: if "source" exists but is not before "created", move it there.
  const sourceIdx = out.indexOf('source')
  const createdIdx = out.indexOf('created')
  if (sourceIdx !== -1 && createdIdx !== -1 && sourceIdx > createdIdx) {
    out.splice(sourceIdx, 1)
    const nextCreatedIdx = out.indexOf('created')
    out.splice(nextCreatedIdx, 0, 'source')
  }
  return out
}

function clampWidth(id: ShopifyOrdersColumnId, w: number): number {
  const m = SHOPIFY_ORDERS_COLUMN_META[id]
  return Math.round(Math.max(m.minWidth, Math.min(m.maxWidth, w)))
}

export function useShopifyOrdersTableColumnLayout() {
  const [order, setOrderState] = useState<ShopifyOrdersColumnId[]>(() => {
    const s = loadStored()
    return normalizeOrder(s.order)
  })
  const [widths, setWidthsState] = useState<
    Partial<Record<ShopifyOrdersColumnId, number>>
  >(() => {
    const s = loadStored()
    return s.widths && typeof s.widths === 'object' ? s.widths : {}
  })
  const [hiddenColumns, setHiddenColumnsState] = useState<ShopifyOrdersColumnId[]>(() =>
    normalizeHidden(loadStored().hidden),
  )

  const orderRef = useRef(order)
  orderRef.current = order
  const widthsRef = useRef(widths)
  widthsRef.current = widths
  const hiddenRef = useRef(hiddenColumns)
  hiddenRef.current = hiddenColumns

  const hiddenSet = useMemo(() => new Set(hiddenColumns), [hiddenColumns])

  const visibleColumnOrder = useMemo(
    () => order.filter((id) => !hiddenSet.has(id)),
    [order, hiddenSet],
  )

  const widthOf = useCallback(
    (id: ShopifyOrdersColumnId) => widths[id] ?? SHOPIFY_ORDERS_COLUMN_META[id].defaultWidth,
    [widths],
  )

  const setOrder = useCallback((next: ShopifyOrdersColumnId[]) => {
    setOrderState(next)
    persist(next, widthsRef.current, hiddenRef.current)
  }, [])

  const setColumnHidden = useCallback((id: ShopifyOrdersColumnId, hidden: boolean) => {
    setHiddenColumnsState((prev) => {
      const set = new Set(prev)
      if (hidden) {
        const visible = orderRef.current.filter((cid) => !set.has(cid))
        if (visible.length <= 1 && visible[0] === id) return prev
        set.add(id)
      } else {
        set.delete(id)
      }
      const next = SHOPIFY_ORDERS_COLUMN_ORDER_DEFAULT.filter((cid) => set.has(cid))
      persist(orderRef.current, widthsRef.current, next)
      return next
    })
  }, [])

  const moveColumn = useCallback((fromId: ShopifyOrdersColumnId, toId: ShopifyOrdersColumnId) => {
    if (fromId === toId) return
    setOrderState((prev) => {
      const i = prev.indexOf(fromId)
      const j = prev.indexOf(toId)
      if (i === -1 || j === -1) return prev
      const next = [...prev]
      next.splice(i, 1)
      next.splice(j, 0, fromId)
      persist(next, widthsRef.current, hiddenRef.current)
      return next
    })
  }, [])

  const beginResize = useCallback(
    (id: ShopifyOrdersColumnId, clientX: number) => {
      const startW = widthOf(id)
      const onMove = (ev: MouseEvent) => {
        const dx = ev.clientX - clientX
        const w = clampWidth(id, startW + dx)
        setWidthsState((prev) => ({ ...prev, [id]: w }))
      }
      const onUp = () => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
        document.body.style.cursor = ''
        document.body.style.userSelect = ''
        setWidthsState((prev) => {
          persist(orderRef.current, prev, hiddenRef.current)
          return prev
        })
      }
      document.body.style.cursor = 'col-resize'
      document.body.style.userSelect = 'none'
      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
    },
    [widthOf],
  )

  const isCustomLayout = useMemo(() => {
    if (hiddenColumns.length > 0) return true
    if (order.length !== SHOPIFY_ORDERS_COLUMN_ORDER_DEFAULT.length) return true
    for (let i = 0; i < order.length; i++) {
      if (order[i] !== SHOPIFY_ORDERS_COLUMN_ORDER_DEFAULT[i]) return true
    }
    for (const id of SHOPIFY_ORDERS_COLUMN_ORDER_DEFAULT) {
      const o = widths[id]
      if (o !== undefined && o !== SHOPIFY_ORDERS_COLUMN_META[id].defaultWidth) return true
    }
    return false
  }, [order, widths, hiddenColumns.length])

  const skeletonColumnWidths = useMemo(
    () => visibleColumnOrder.map((id) => `${widthOf(id)}px`),
    [visibleColumnOrder, widthOf],
  )

  const clearColumnWidth = useCallback((id: ShopifyOrdersColumnId) => {
    setWidthsState((prev) => {
      if (prev[id] === undefined) return prev
      const next = { ...prev }
      delete next[id]
      persist(orderRef.current, next, hiddenRef.current)
      return next
    })
  }, [])

  const resetLayout = useCallback(() => {
    const defaultOrder = [...SHOPIFY_ORDERS_COLUMN_ORDER_DEFAULT]
    setOrderState(defaultOrder)
    setWidthsState({})
    setHiddenColumnsState([])
    persist(defaultOrder, {}, [])
  }, [])

  return {
    order,
    visibleColumnOrder,
    widths,
    widthOf,
    setOrder,
    setColumnHidden,
    moveColumn,
    beginResize,
    clearColumnWidth,
    resetLayout,
    isCustomLayout,
    skeletonColumnWidths,
  }
}
