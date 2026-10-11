/** Types & données factices — alignés visuellement sur les captures « Academy » */

export type KpiStat = {
  id: string
  label: string
  value: string
  hint: string
  trend?: string
}

/** Compat : 4 premières métriques ERP (si besoin ailleurs) */
export const kpiStats: KpiStat[] = [
  {
    id: 'revenue',
    label: 'Revenue (30d)',
    value: '€284 420',
    hint: 'vs previous period',
    trend: '+8.4%',
  },
  {
    id: 'orders',
    label: 'Orders',
    value: '1 842',
    hint: 'confirmed & shipped',
    trend: '+3.1%',
  },
  {
    id: 'stock',
    label: 'Stock alerts',
    value: '37',
    hint: 'SKUs below safety stock',
    trend: '-6 since yesterday',
  },
  {
    id: 'clients',
    label: 'Active clients',
    value: '512',
    hint: 'with activity in last 60 days',
    trend: '+12 new',
  },
]

export type AcademyKpi = {
  id: string
  layout: 'dual-bar' | 'single-bar' | 'line-hero' | 'stat-icon'
  label: string
  trend?: string
  trendNegative?: boolean
  hint?: string
  /** principal chiffre (bar / stat) */
  value?: string
  /** grande valeur style « 175K » pour line-hero */
  hero?: string
  pill?: string
  statIcon?: 'cart' | 'dollar' | 'bookmark'
}

export const academyDashboardKpis: AcademyKpi[] = [
  {
    id: 'profit',
    layout: 'dual-bar',
    label: 'Total Profit',
    value: '$88.5k',
    trend: '-18%',
    trendNegative: true,
    hint: 'Last 7 days',
  },
  {
    id: 'billing',
    layout: 'single-bar',
    label: 'Total Revenue',
    value: '$42.5k',
    trend: '-22%',
    trendNegative: true,
    hint: 'Same period YTD',
  },
  {
    id: 'sessions',
    layout: 'line-hero',
    label: 'Impressions',
    hero: '175K',
    trend: '+24%',
    hint: 'Organic + paid',
  },
  {
    id: 'orders',
    layout: 'stat-icon',
    label: 'Total Orders',
    value: '155K',
    trend: '+22%',
    pill: 'Last 4 months',
    statIcon: 'cart',
  },
  {
    id: 'invoices',
    layout: 'stat-icon',
    label: 'Total Profit',
    value: '$89.34k',
    trend: '-16%',
    trendNegative: true,
    pill: 'Last One year',
    statIcon: 'dollar',
  },
  {
    id: 'watchlist',
    layout: 'stat-icon',
    label: 'Bookmarks',
    value: '$1,200',
    trend: '+38%',
    pill: 'Last 6 months',
    statIcon: 'bookmark',
  },
]

export type RevenuePoint = {
  month: string
  revenue: number
}

export const revenueSeries: RevenuePoint[] = [
  { month: 'Jan', revenue: 182_400 },
  { month: 'Fév', revenue: 198_200 },
  { month: 'Mar', revenue: 205_900 },
  { month: 'Avr', revenue: 214_300 },
  { month: 'Mai', revenue: 228_750 },
  { month: 'Juin', revenue: 241_100 },
  { month: 'Juil', revenue: 236_400 },
  { month: 'Août', revenue: 252_800 },
  { month: 'Sep', revenue: 261_500 },
  { month: 'Oct', revenue: 274_200 },
  { month: 'Nov', revenue: 279_950 },
  { month: 'Déc', revenue: 284_420 },
]

export type OrderRow = {
  id: string
  client: string
  amount: number
  status: 'Paid' | 'Pending' | 'Shipped' | 'Cancelled'
  placedAt: string
}

export const recentOrders: OrderRow[] = [
  {
    id: 'SO-10482',
    client: 'Atelier Lumière SAS',
    amount: 12_480,
    status: 'Shipped',
    placedAt: '2026-04-22',
  },
  {
    id: 'SO-10481',
    client: 'BioMarché Nord',
    amount: 6_320,
    status: 'Paid',
    placedAt: '2026-04-22',
  },
  {
    id: 'SO-10480',
    client: 'Cime Logistics',
    amount: 21_900,
    status: 'Pending',
    placedAt: '2026-04-21',
  },
  {
    id: 'SO-10479',
    client: 'Hôtel des Vosges',
    amount: 3_105,
    status: 'Paid',
    placedAt: '2026-04-21',
  },
  {
    id: 'SO-10478',
    client: 'TechFab Industries',
    amount: 48_750,
    status: 'Shipped',
    placedAt: '2026-04-20',
  },
  {
    id: 'SO-10477',
    client: 'Maison Dupré',
    amount: 1_980,
    status: 'Cancelled',
    placedAt: '2026-04-20',
  },
  {
    id: 'SO-10476',
    client: 'Verte Énergie',
    amount: 9_640,
    status: 'Paid',
    placedAt: '2026-04-19',
  },
  {
    id: 'SO-10475',
    client: 'Cuisine Pro 44',
    amount: 15_200,
    status: 'Shipped',
    placedAt: '2026-04-19',
  },
]

export const kpiRevenueDualBars = [
  { week: 'S1', actual: 32, plan: 24 },
  { week: 'S2', actual: 28, plan: 26 },
  { week: 'S3', actual: 36, plan: 30 },
  { week: 'S4', actual: 34, plan: 31 },
  { week: 'S5', actual: 40, plan: 33 },
  { week: 'S6', actual: 38, plan: 35 },
  { week: 'S7', actual: 42, plan: 36 },
]

export const kpiSingleTealBars = [
  { w: 'W1', v: 22 },
  { w: 'W2', v: 28 },
  { w: 'W3', v: 26 },
  { w: 'W4', v: 32 },
  { w: 'W5', v: 30 },
  { w: 'W6', v: 36 },
  { w: 'W7', v: 34 },
]

export const kpiSessionsOrangeLine = [
  { i: 1, v: 118 },
  { i: 2, v: 122 },
  { i: 3, v: 128 },
  { i: 4, v: 132 },
  { i: 5, v: 138 },
  { i: 6, v: 148 },
  { i: 7, v: 156 },
  { i: 8, v: 162 },
  { i: 9, v: 168 },
  { i: 10, v: 170 },
  { i: 11, v: 174 },
  { i: 12, v: 175 },
]

export type CategoryBarRow = {
  name: string
  pct: number
  /** Texte court à l’intérieur de la barre (blanc) */
  inside: string
}

export const topCategoriesByRevenue: CategoryBarRow[] = [
  { name: 'UI design', inside: 'UI design', pct: 99 },
  { name: 'UX design', inside: 'UX', pct: 92 },
  { name: 'Music', inside: 'Music', pct: 76 },
  { name: 'Animation', inside: 'Anim', pct: 71 },
  { name: 'React', inside: 'React', pct: 63 },
  { name: 'SEO', inside: 'SEO', pct: 45 },
]

export const fulfillmentSparkline = [
  { d: '1', rate: 82 },
  { d: '2', rate: 84 },
  { d: '3', rate: 86 },
  { d: '4', rate: 88 },
  { d: '5', rate: 89 },
  { d: '6', rate: 91 },
  { d: '7', rate: 90 },
  { d: '8', rate: 91 },
  { d: '9', rate: 92 },
  { d: '10', rate: 91 },
  { d: '11', rate: 92.2 },
  { d: '12', rate: 92.8 },
]

export type FunnelMetric = {
  label: string
  subvalue: string
  change: string
  positive: boolean
}

export const fulfillmentSideMetrics: FunnelMetric[] = [
  { label: 'Impressions', subvalue: '12.2K visits', change: '+6.2%', positive: true },
  { label: 'Added to cart', subvalue: '32 deals', change: '+12.8%', positive: true },
  { label: 'Checkout', subvalue: '21 orders', change: '+18.4%', positive: true },
  { label: 'Purchased', subvalue: '12 invoices', change: '-3.1%', positive: false },
]

export type PerfPoint = { x: string; y: number }

export const performanceSeries: Record<'orders' | 'revenue' | 'warehouse', PerfPoint[]> = {
  orders: [
    { x: 'Mon', y: 42 },
    { x: 'Tue', y: 38 },
    { x: 'Wed', y: 55 },
    { x: 'Thu', y: 48 },
    { x: 'Fri', y: 62 },
    { x: 'Sat', y: 28 },
    { x: 'Sun', y: 22 },
  ],
  revenue: [
    { x: 'Mon', y: 32 },
    { x: 'Tue', y: 44 },
    { x: 'Wed', y: 40 },
    { x: 'Thu', y: 52 },
    { x: 'Fri', y: 58 },
    { x: 'Sat', y: 36 },
    { x: 'Sun', y: 30 },
  ],
  warehouse: [
    { x: 'Mon', y: 88 },
    { x: 'Tue', y: 92 },
    { x: 'Wed', y: 90 },
    { x: 'Thu', y: 95 },
    { x: 'Fri', y: 91 },
    { x: 'Sat', y: 70 },
    { x: 'Sun', y: 65 },
  ],
}

export const weeklyOverviewLines = [
  'Revenue: €89,400 (↑ 8% vs WoW)',
  '286 orders confirmed',
  'Returns: 1.8% of revenue',
  'Avg. ship time: 1.6 days',
]
