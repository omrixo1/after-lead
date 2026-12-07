/** Rough per-row timings for dry-run duration estimates (local/prod pooler, conservative). */
const MS = {
  connection: 80,
  connectionRequest: 20,
  boutique: 40,
  salesChannel: 40,
  carrier: 40,
  product: 25,
  variant: 15,
  order: 12,
  stockUnit: 2,
  stockLayer: 4,
  movement: 3,
  expense: 10,
  member: 30,
  financeEmployee: 25,
  warehouse: 50,
  /** Fixed overhead: pause/drain/resume/diagnose/archive. */
  overhead: 8_000,
} as const

export type MergeRowCountsForEstimate = {
  appConnections: number
  connectionRequests: number
  boutiques: number
  salesChannels: number
  carriers: number
  products: number
  variants: number
  orders: number
  stockUnits: number
  stockLayers: number
  movements: number
  expenses: number
  members: number
  financeEmployees: number
  warehouses: number
}

export type MergeStepEstimate = {
  id: string
  label: string
  rows: number
  estimatedMs: number
}

/** Named apply steps used when the dry-run estimate exceeds 60 s (resumable). */
export const MERGE_APPLY_STEPS = [
  'pause_drain',
  'move_connections',
  'move_catalog',
  'move_orders',
  'move_stock',
  'move_members',
  'archive_source',
  'resume_diagnose',
] as const

export type MergeApplyStepId = (typeof MERGE_APPLY_STEPS)[number]

export function estimateMergeDuration(counts: MergeRowCountsForEstimate): {
  steps: MergeStepEstimate[]
  totalEstimatedMs: number
  recommendResumableSteps: boolean
} {
  const steps: MergeStepEstimate[] = [
    {
      id: 'pause_drain',
      label: 'Pause store webhooks + drain in-flight receipts',
      rows: counts.appConnections,
      estimatedMs: MS.overhead / 2 + counts.appConnections * 200,
    },
    {
      id: 'move_connections',
      label: 'Move AppConnections, ConnectionRequests, ProductMappings, ChannelProducts',
      rows: counts.appConnections + counts.connectionRequests,
      estimatedMs:
        counts.appConnections * MS.connection + counts.connectionRequests * MS.connectionRequest,
    },
    {
      id: 'move_catalog',
      label: 'Move boutiques, sales channels, products, variants',
      rows: counts.boutiques + counts.salesChannels + counts.products + counts.variants,
      estimatedMs:
        counts.boutiques * MS.boutique +
        counts.salesChannels * MS.salesChannel +
        counts.products * MS.product +
        counts.variants * MS.variant,
    },
    {
      id: 'move_orders',
      label: 'Move orders (+ related history)',
      rows: counts.orders,
      estimatedMs: counts.orders * MS.order,
    },
    {
      id: 'move_stock',
      label: 'Move warehouses, stock units, FIFO layers, movements',
      rows: counts.warehouses + counts.stockUnits + counts.stockLayers + counts.movements,
      estimatedMs:
        counts.warehouses * MS.warehouse +
        counts.stockUnits * MS.stockUnit +
        counts.stockLayers * MS.stockLayer +
        counts.movements * MS.movement,
    },
    {
      id: 'move_members',
      label: 'Move / merge members, finance employees, carriers, expenses',
      rows: counts.members + counts.financeEmployees + counts.carriers + counts.expenses,
      estimatedMs:
        counts.members * MS.member +
        counts.financeEmployees * MS.financeEmployee +
        counts.carriers * MS.carrier +
        counts.expenses * MS.expense,
    },
    {
      id: 'archive_source',
      label: 'Archive source workspace',
      rows: 1,
      estimatedMs: 500,
    },
    {
      id: 'resume_diagnose',
      label: 'Resume webhooks + diagnose moved connections',
      rows: counts.appConnections,
      estimatedMs: MS.overhead / 2 + counts.appConnections * 1_500,
    },
  ]
  const totalEstimatedMs = steps.reduce((s, step) => s + step.estimatedMs, 0)
  return {
    steps,
    totalEstimatedMs,
    recommendResumableSteps: totalEstimatedMs > 60_000,
  }
}

export function formatDurationMs(ms: number): string {
  if (ms < 1_000) return `${Math.round(ms)} ms`
  const sec = ms / 1_000
  if (sec < 60) return `~${sec.toFixed(1)} s`
  const min = Math.floor(sec / 60)
  const rem = Math.round(sec % 60)
  return `~${min} min ${rem} s`
}

/** Workspaces that may be --apply'd without --confirm=<from-slug>. */
export const TEST_WORKSPACE_SLUGS = new Set(['vea', 'wms-demo-test'])

export function assertApplyWorkspaceAllowed(opts: {
  fromSlug: string
  intoSlug: string
  confirmFromSlug: string | null
}): void {
  const from = opts.fromSlug.trim().toLowerCase()
  const into = opts.intoSlug.trim().toLowerCase()
  const bothTest = TEST_WORKSPACE_SLUGS.has(from) && TEST_WORKSPACE_SLUGS.has(into)
  if (bothTest) return
  const confirm = (opts.confirmFromSlug ?? '').trim().toLowerCase()
  if (!confirm) {
    throw new Error(
      `Refusing --apply on non-test workspace(s) "${from}" → "${into}". ` +
        `Pass --confirm=${from} to proceed, or use only vea / wms-demo-test.`,
    )
  }
  if (confirm !== from) {
    throw new Error(
      `--confirm must equal the source slug (${from}); got "${confirm}".`,
    )
  }
}
