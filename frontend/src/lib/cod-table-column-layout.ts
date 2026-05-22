import { useCallback, useMemo, useState } from 'react'

export type CodColumnId =
  | 'order'
  | 'orderTotal'
  | 'qty'
  | 'client'
  | 'source'
  | 'call'
  | 'confirm'
  | 'attempts'
  | 'phone'
  | 'product'
  | 'delivery'
  | 'created'
  | 'status'
  | 'details'

export const COD_COLUMN_ORDER_DEFAULT: CodColumnId[] = [
  'order',
  'orderTotal',
  'qty',
  'client',
  'phone',
  'call',
  'confirm',
  'attempts',
  'product',
  'delivery',
  'status',
  'created',
  'source',
  'details',
]

export const COD_COLUMN_META: Record<
  CodColumnId,
  { label: string; defaultWidth: number; minWidth: number; maxWidth: number }
> = {
  order: { label: 'Commande', defaultWidth: 72, minWidth: 52, maxWidth: 140 },
  orderTotal: { label: 'Montant', defaultWidth: 88, minWidth: 72, maxWidth: 140 },
  qty: { label: 'Qté', defaultWidth: 48, minWidth: 40, maxWidth: 72 },
  client: { label: 'Client', defaultWidth: 160, minWidth: 96, maxWidth: 320 },
  source: { label: 'Source', defaultWidth: 100, minWidth: 72, maxWidth: 200 },
  call: { label: 'Appel', defaultWidth: 176, minWidth: 132, maxWidth: 320 },
  confirm: { label: 'Confirmer', defaultWidth: 120, minWidth: 96, maxWidth: 200 },
  attempts: { label: 'Tentatives', defaultWidth: 72, minWidth: 56, maxWidth: 120 },
  phone: { label: 'Tél.', defaultWidth: 120, minWidth: 88, maxWidth: 200 },
  product: { label: 'Produit', defaultWidth: 160, minWidth: 96, maxWidth: 360 },
  delivery: { label: 'Livraison', defaultWidth: 220, minWidth: 160, maxWidth: 340 },
  created: { label: 'Créée', defaultWidth: 104, minWidth: 80, maxWidth: 180 },
  status: { label: 'Statut', defaultWidth: 120, minWidth: 88, maxWidth: 200 },
  details: { label: 'Détails', defaultWidth: 92, minWidth: 80, maxWidth: 140 },
}

const STORAGE_KEY = 'erp_cod_confirmations_table_columns_v9'

type StoredLayout = {
  order?: CodColumnId[]
  widths?: Partial<Record<CodColumnId, number>>
  /** Column ids hidden from the table */
  hidden?: CodColumnId[]
}

type ColumnLayoutState = {
  order: CodColumnId[]
  widths: Partial<Record<CodColumnId, number>>
  hiddenColumns: CodColumnId[]
}

let storedLayoutCache: StoredLayout | null | undefined
let persistDebounceTimer: ReturnType<typeof setTimeout> | null = null
let lastPersistPayload = ''

function readStoredOnce(): StoredLayout {
  if (storedLayoutCache !== undefined) return storedLayoutCache ?? {}
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    storedLayoutCache = raw ? (JSON.parse(raw) as StoredLayout) : {}
  } catch {
    storedLayoutCache = {}
  }
  return storedLayoutCache
}

function normalizeWidths(raw: unknown): Partial<Record<CodColumnId, number>> {
  if (!raw || typeof raw !== 'object') return {}
  const out: Partial<Record<CodColumnId, number>> = {}
  const record = raw as Partial<Record<CodColumnId, unknown>>
  for (const id of COD_COLUMN_ORDER_DEFAULT) {
    const value = record[id]
    if (typeof value !== 'number' || !Number.isFinite(value)) continue
    out[id] = clampWidth(id, value)
  }
  return out
}

function loadInitialLayout(): ColumnLayoutState {
  const stored = readStoredOnce()
  return {
    order: normalizeOrder(stored.order),
    widths: normalizeWidths(stored.widths),
    hiddenColumns: normalizeHidden(stored.hidden),
  }
}

/** Écriture localStorage espacée (redimensionnement / glisser-déposer). */
function persist(
  order: CodColumnId[],
  widths: Partial<Record<CodColumnId, number>>,
  hidden: CodColumnId[],
) {
  const payload = JSON.stringify({ order, widths, hidden })
  storedLayoutCache = { order, widths, hidden }
  if (payload === lastPersistPayload) return
  lastPersistPayload = payload
  if (persistDebounceTimer != null) clearTimeout(persistDebounceTimer)
  persistDebounceTimer = setTimeout(() => {
    persistDebounceTimer = null
    try {
      localStorage.setItem(STORAGE_KEY, payload)
    } catch {
      // ignore quota / private mode
    }
  }, 150)
}

function normalizeHidden(raw: unknown): CodColumnId[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<CodColumnId>()
  const out: CodColumnId[] = []
  for (const x of raw) {
    if (typeof x !== 'string') continue
    const id = x as CodColumnId
    if (!COD_COLUMN_ORDER_DEFAULT.includes(id) || seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  const visible = COD_COLUMN_ORDER_DEFAULT.length - out.length
  if (visible < 1) return []
  return out
}

function normalizeOrder(raw: unknown): CodColumnId[] {
  const base = [...COD_COLUMN_ORDER_DEFAULT]
  if (!Array.isArray(raw)) return base
  const seen = new Set<CodColumnId>()
  const out: CodColumnId[] = []
  for (const x of raw) {
    if (typeof x !== 'string') continue
    const id = x as CodColumnId
    if (!base.includes(id) || seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  for (const id of base) {
    if (!seen.has(id)) out.push(id)
  }
  return placeStatusAfterDelivery(out)
}

function placeStatusAfterDelivery(order: CodColumnId[]): CodColumnId[] {
  const withoutStatus: CodColumnId[] = order.filter((id) => id !== 'status')
  const deliveryIndex = withoutStatus.indexOf('delivery')
  if (deliveryIndex < 0) return order
  const next = [...withoutStatus]
  next.splice(deliveryIndex + 1, 0, 'status')
  return next
}

function clampWidth(id: CodColumnId, w: number): number {
  const m = COD_COLUMN_META[id]
  return Math.round(Math.max(m.minWidth, Math.min(m.maxWidth, w)))
}

export function useCodTableColumnLayout() {
  const [layout, setLayout] = useState<ColumnLayoutState>(() => loadInitialLayout())
  const { order, widths, hiddenColumns } = layout

  const hiddenSet = useMemo(() => new Set(hiddenColumns), [hiddenColumns])

  const visibleColumnOrder = useMemo(
    () => order.filter((id) => !hiddenSet.has(id)),
    [order, hiddenSet],
  )

  const widthOf = useCallback(
    (id: CodColumnId) => widths[id] ?? COD_COLUMN_META[id].defaultWidth,
    [widths],
  )

  const setOrder = useCallback((next: CodColumnId[]) => {
    setLayout((prev) => {
      const state = { ...prev, order: next }
      persist(state.order, state.widths, state.hiddenColumns)
      return state
    })
  }, [])

  const setColumnHidden = useCallback((id: CodColumnId, hidden: boolean) => {
    setLayout((prev) => {
      const set = new Set(prev.hiddenColumns)
      if (hidden) {
        const visible = prev.order.filter((cid) => !set.has(cid))
        if (visible.length <= 1 && visible[0] === id) return prev
        set.add(id)
      } else {
        set.delete(id)
      }
      const hiddenColumnsNext = COD_COLUMN_ORDER_DEFAULT.filter((cid) => set.has(cid))
      const state = { ...prev, hiddenColumns: hiddenColumnsNext }
      persist(state.order, state.widths, state.hiddenColumns)
      return state
    })
  }, [])

  const moveColumn = useCallback((fromId: CodColumnId, toId: CodColumnId) => {
    if (fromId === toId) return
    setLayout((prev) => {
      const i = prev.order.indexOf(fromId)
      const j = prev.order.indexOf(toId)
      if (i === -1 || j === -1) return prev
      const orderNext = [...prev.order]
      orderNext.splice(i, 1)
      orderNext.splice(j, 0, fromId)
      const state = { ...prev, order: orderNext }
      persist(state.order, state.widths, state.hiddenColumns)
      return state
    })
  }, [])

  const beginResize = useCallback(
    (id: CodColumnId, clientX: number) => {
      const startW = widthOf(id)
      const onMove = (ev: MouseEvent) => {
        const dx = ev.clientX - clientX
        const w = clampWidth(id, startW + dx)
        setLayout((prev) => ({ ...prev, widths: { ...prev.widths, [id]: w } }))
      }
      const onUp = () => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
        document.body.style.cursor = ''
        document.body.style.userSelect = ''
        setLayout((prev) => {
          persist(prev.order, prev.widths, prev.hiddenColumns)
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
    if (order.length !== COD_COLUMN_ORDER_DEFAULT.length) return true
    for (let i = 0; i < order.length; i++) {
      if (order[i] !== COD_COLUMN_ORDER_DEFAULT[i]) return true
    }
    for (const id of COD_COLUMN_ORDER_DEFAULT) {
      const o = widths[id]
      if (o !== undefined && o !== COD_COLUMN_META[id].defaultWidth) return true
    }
    return false
  }, [order, widths, hiddenColumns.length])

  const skeletonColumnWidths = useMemo(
    () => visibleColumnOrder.map((id) => `minmax(0, ${widthOf(id)}px)`),
    [visibleColumnOrder, widthOf],
  )

  /** Largeur minimale alignée sur le tableau réel (checkbox + colonnes visibles). */
  const skeletonTableMinWidth = useMemo(
    () => 40 + visibleColumnOrder.reduce((sum, id) => sum + widthOf(id), 0),
    [visibleColumnOrder, widthOf],
  )

  const clearColumnWidth = useCallback((id: CodColumnId) => {
    setLayout((prev) => {
      if (prev.widths[id] === undefined) return prev
      const widthsNext = { ...prev.widths }
      delete widthsNext[id]
      const state = { ...prev, widths: widthsNext }
      persist(state.order, state.widths, state.hiddenColumns)
      return state
    })
  }, [])

  const resetLayout = useCallback(() => {
    const state: ColumnLayoutState = {
      order: [...COD_COLUMN_ORDER_DEFAULT],
      widths: {},
      hiddenColumns: [],
    }
    setLayout(state)
    persist(state.order, state.widths, state.hiddenColumns)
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
    skeletonTableMinWidth,
  }
}
