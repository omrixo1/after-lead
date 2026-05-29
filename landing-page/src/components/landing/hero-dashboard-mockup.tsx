'use client'

import { AfterLeadLogo } from '@/components/landing/after-lead-logo'

type KpiTheme = {
  card: string
  label: string
  iconWrap: string
  iconColor: string
  chartStroke: string
  insight: string
}

/** Aligné sur frontend/src/components/analytics/analytics-dashboard-shared.ts */
const KPI_THEMES: KpiTheme[] = [
  {
    card: 'border-[#DDD6FE] bg-[#F5F3FF] ring-1 ring-violet-100/80 shadow-[0_1px_2px_rgba(99,102,241,0.08),0_8px_22px_rgba(99,102,241,0.12),inset_0_1px_0_rgba(255,255,255,0.85)] dark:border-indigo-900/45 dark:bg-indigo-950/30 dark:ring-indigo-400/12',
    label: 'text-[#6D5BD0] dark:text-indigo-300',
    iconWrap: 'bg-[#EDE9FE] ring-1 ring-violet-200/70 dark:bg-indigo-900/55 dark:ring-indigo-400/20',
    iconColor: 'text-[#6366F1] dark:text-indigo-400',
    chartStroke: '#6366F1',
    insight: 'text-[#5B51C8] dark:text-indigo-300',
  },
  {
    card: 'border-[#A7F3D0] bg-[#ECFDF5] ring-1 ring-emerald-100/80 shadow-[0_1px_2px_rgba(16,185,129,0.08),0_8px_22px_rgba(16,185,129,0.12),inset_0_1px_0_rgba(255,255,255,0.85)] dark:border-emerald-900/45 dark:bg-emerald-950/30 dark:ring-emerald-400/12',
    label: 'text-[#059669] dark:text-emerald-300',
    iconWrap: 'bg-[#D1FAE5] ring-1 ring-emerald-200/70 dark:bg-emerald-900/55 dark:ring-emerald-400/20',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    chartStroke: '#059669',
    insight: 'text-[#047857] dark:text-emerald-300',
  },
  {
    card: 'border-[#BFDBFE] bg-[#EFF6FF] ring-1 ring-sky-100/80 shadow-[0_1px_2px_rgba(59,130,246,0.08),0_8px_22px_rgba(59,130,246,0.12),inset_0_1px_0_rgba(255,255,255,0.85)] dark:border-sky-900/45 dark:bg-sky-950/30 dark:ring-sky-400/12',
    label: 'text-[#2563EB] dark:text-sky-300',
    iconWrap: 'bg-[#DBEAFE] ring-1 ring-sky-200/70 dark:bg-sky-900/55 dark:ring-sky-400/20',
    iconColor: 'text-sky-600 dark:text-sky-400',
    chartStroke: '#2563EB',
    insight: 'text-[#1D4ED8] dark:text-sky-300',
  },
  {
    card: 'border-[#A5F3FC] bg-[#ECFEFF] ring-1 ring-cyan-100/80 shadow-[0_1px_2px_rgba(6,182,212,0.08),0_8px_22px_rgba(6,182,212,0.12),inset_0_1px_0_rgba(255,255,255,0.85)] dark:border-cyan-900/45 dark:bg-cyan-950/30 dark:ring-cyan-400/12',
    label: 'text-[#0891B2] dark:text-cyan-300',
    iconWrap: 'bg-[#CFFAFE] ring-1 ring-cyan-200/70 dark:bg-cyan-900/55 dark:ring-cyan-400/20',
    iconColor: 'text-cyan-600 dark:text-cyan-400',
    chartStroke: '#0891B2',
    insight: 'text-[#0E7490] dark:text-cyan-300',
  },
]

type NavItem = {
  label: string
  active?: boolean
  icon: React.ReactNode
}

type NavSection = {
  label: string
  items: NavItem[]
}

const navSections: NavSection[] = [
  {
    label: 'Overview',
    items: [
      { label: 'Dashboard', active: true, icon: <IconLayoutDashboard /> },
      { label: 'Calendrier', icon: <IconCalendar /> },
    ],
  },
  {
    label: 'Analytics',
    items: [{ label: 'Meta Ads', icon: <IconMegaphone /> }],
  },
  {
    label: 'Orders',
    items: [
      { label: 'All Orders', icon: <IconShoppingCart /> },
      { label: 'Confirmation', icon: <IconPhone /> },
      { label: 'Delivery', icon: <IconTruck /> },
    ],
  },
]

const kpis = [
  {
    title: 'Total leads',
    subtitle: 'Leads Shopify sur la période',
    value: '12 438',
    insight: 'En hausse',
    sparkline: 'M0,28 L24,24 L48,26 L72,18 L96,20 L120,12 L144,14',
    icon: <IconUsers />,
  },
  {
    title: 'ROAS',
    subtitle: 'Revenu livré / dépenses pub',
    value: '×3,42',
    insight: 'ROAS élevé',
    sparkline: 'M0,30 L24,26 L48,22 L72,18 L96,14 L120,10 L144,6',
    icon: <IconTarget />,
  },
  {
    title: 'Taux confirmation',
    subtitle: 'Leads confirmés / leads COD',
    value: '68,2 %',
    insight: 'Bon',
    sparkline: 'M0,22 L24,20 L48,24 L72,16 L96,18 L120,14 L144,12',
    icon: <IconCheckCircle />,
  },
  {
    title: 'Taux livraison',
    subtitle: 'Livrées / expédiées',
    value: '91,4 %',
    insight: 'Excellent',
    sparkline: 'M0,26 L24,22 L48,20 L72,16 L96,12 L120,10 L144,8',
    icon: <IconTruck />,
  },
  {
    title: 'Revenu livré',
    subtitle: 'CA des commandes livrées',
    value: '48 200 TND',
    insight: 'Stable +',
    sparkline: 'M0,32 L24,28 L48,26 L72,20 L96,22 L120,16 L144,12',
    icon: <IconBanknote />,
  },
  {
    title: 'Coût / lead',
    subtitle: 'Pub / total leads',
    value: '1,24 TND',
    insight: 'Moyen',
    sparkline: 'M0,8 L24,12 L48,10 L72,16 L96,14 L120,18 L144,22',
    icon: <IconCoins />,
  },
]

const statusSlices = [
  { label: 'Livrées', pct: 42, color: '#059669' },
  { label: 'Confirmées', pct: 28, color: '#6366F1' },
  { label: 'En cours', pct: 18, color: '#2563EB' },
  { label: 'Retours', pct: 12, color: '#f97316' },
]

function IconLayoutDashboard() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="3" y="3" width="7" height="9" rx="1" />
      <rect x="14" y="3" width="7" height="5" rx="1" />
      <rect x="14" y="12" width="7" height="9" rx="1" />
      <rect x="3" y="16" width="7" height="5" rx="1" />
    </svg>
  )
}

function IconCalendar() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  )
}

function IconMegaphone() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="m3 11 18-5v12L3 14v-3z" />
      <path d="M11 6v12" />
    </svg>
  )
}

function IconShoppingCart() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <circle cx="8" cy="21" r="1" />
      <circle cx="19" cy="21" r="1" />
      <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />
    </svg>
  )
}

function IconPhone() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
    </svg>
  )
}

function IconTruck() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" />
      <path d="M15 18h2" />
      <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14" />
      <circle cx="17" cy="18" r="2" />
      <circle cx="7" cy="18" r="2" />
    </svg>
  )
}

function IconUsers() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  )
}

function IconTarget() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="6" />
      <circle cx="12" cy="12" r="2" />
    </svg>
  )
}

function IconCheckCircle() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
      <path d="m9 11 3 3L22 4" />
    </svg>
  )
}

function IconBanknote() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect width="20" height="12" x="2" y="6" rx="2" />
      <circle cx="12" cy="12" r="2" />
      <path d="M6 12h.01M18 12h.01" />
    </svg>
  )
}

function IconCoins() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <circle cx="8" cy="8" r="6" />
      <path d="M18.09 10.37A6 6 0 1 1 6.34 18.34" />
      <path d="M7 6h1v4M9.5 8H6.5" />
    </svg>
  )
}

function IconSearch() {
  return (
    <svg viewBox="0 0 24 24" className="size-3 shrink-0 opacity-40" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  )
}

function KpiCard({
  title,
  subtitle,
  value,
  insight,
  sparkline,
  icon,
  theme,
}: {
  title: string
  subtitle: string
  value: string
  insight: string
  sparkline: string
  icon: React.ReactNode
  theme: KpiTheme
}) {
  return (
    <article
      className={`relative overflow-hidden rounded-xl border p-2 sm:rounded-2xl sm:p-2.5 ${theme.card}`}
    >
      <div className="pointer-events-none absolute inset-0 rounded-[inherit] bg-gradient-to-br from-white/35 via-white/5 to-transparent opacity-70 dark:from-white/[0.07] dark:via-transparent dark:opacity-100" />
      <div className="relative flex items-start justify-between gap-1">
        <div className="min-w-0 flex-1">
          <p className={`truncate text-[9px] font-medium sm:text-[10px] ${theme.label}`}>{title}</p>
          <p className="mt-0.5 truncate text-[8px] text-[var(--mock-t-muted)] sm:text-[9px]">{subtitle}</p>
        </div>
        <div className={`flex size-6 shrink-0 items-center justify-center rounded-md sm:size-7 sm:rounded-lg ${theme.iconWrap} ${theme.iconColor}`}>
          {icon}
        </div>
      </div>
      <p className="relative mt-1.5 text-sm font-semibold tabular-nums tracking-tight text-[var(--mock-t-strong)] sm:mt-2 sm:text-base">
        {value}
      </p>
      <div className="relative mt-1 flex items-end justify-between gap-1">
        <span className={`text-[8px] font-medium sm:text-[9px] ${theme.insight}`}>{insight}</span>
        <svg viewBox="0 0 144 32" className="h-5 w-[52%] shrink-0 sm:h-6" preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id={`spark-${title}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={theme.chartStroke} stopOpacity="0.22" />
              <stop offset="100%" stopColor={theme.chartStroke} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`${sparkline} L144,32 L0,32 Z`} fill={`url(#spark-${title})`} />
          <path
            d={sparkline}
            fill="none"
            stroke={theme.chartStroke}
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </article>
  )
}

function StatusDonutMock() {
  let offset = 0
  const segments = statusSlices.map((slice) => {
    const dash = `${slice.pct} ${100 - slice.pct}`
    const segment = { ...slice, dash, offset: -offset }
    offset += slice.pct
    return segment
  })

  return (
    <div className="flex h-full min-h-0 flex-col rounded-xl border border-[var(--mock-border)] bg-white p-2.5 dark:bg-[var(--mock-sidebar)] sm:rounded-2xl sm:p-3">
      <p className="text-[9px] font-medium text-[var(--mock-t-subtle)] sm:text-[10px]">Répartition commandes</p>
      <div className="mt-2 flex min-h-0 flex-1 items-center gap-2 sm:gap-3">
        <div className="relative size-14 shrink-0 sm:size-16">
          <svg viewBox="0 0 36 36" className="size-full -rotate-90" aria-hidden>
            <circle cx="18" cy="18" r="14" fill="none" stroke="var(--mock-progress)" strokeWidth="4" />
            {segments.map((seg) => (
              <circle
                key={seg.label}
                cx="18"
                cy="18"
                r="14"
                fill="none"
                stroke={seg.color}
                strokeWidth="4"
                strokeDasharray={seg.dash}
                strokeDashoffset={seg.offset}
                strokeLinecap="butt"
              />
            ))}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-[9px] font-semibold tabular-nums text-[var(--mock-t-strong)] sm:text-[10px]">847</span>
            <span className="text-[7px] text-[var(--mock-t-muted)]">cmd.</span>
          </div>
        </div>
        <ul className="min-w-0 flex-1 space-y-1">
          {statusSlices.map((slice) => (
            <li key={slice.label} className="flex items-center justify-between gap-2 text-[8px] sm:text-[9px]">
              <span className="flex min-w-0 items-center gap-1.5 text-[var(--mock-t-body)]">
                <span className="size-1.5 shrink-0 rounded-full" style={{ background: slice.color }} />
                <span className="truncate">{slice.label}</span>
              </span>
              <span className="shrink-0 tabular-nums text-[var(--mock-t-muted)]">{slice.pct} %</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function RevenueChartMock() {
  const areaPath =
    'M0,52 L32,44 L64,40 L96,28 L128,32 L160,18 L192,22 L224,12 L256,16 L288,8 L320,12 L352,4 L384,8'
  return (
    <div className="flex h-full min-h-0 flex-col rounded-xl border border-[var(--mock-border)] bg-white p-2.5 dark:bg-[var(--mock-sidebar)] sm:rounded-2xl sm:p-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[9px] font-medium text-[var(--mock-t-subtle)] sm:text-[10px]">Revenu livré · 7 jours</p>
        <span className="font-mono text-[9px] tabular-nums text-brand sm:text-[10px]">48 200 TND</span>
      </div>
      <div className="relative mt-2 min-h-0 flex-1">
        <svg viewBox="0 0 384 56" className="h-full w-full" preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id="hero-revenue-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgb(252,90,49)" stopOpacity="0.2" />
              <stop offset="100%" stopColor="rgb(252,90,49)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`${areaPath} L384,56 L0,56 Z`} fill="url(#hero-revenue-fill)" />
          <path
            d={areaPath}
            fill="none"
            stroke="rgb(252,90,49)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </div>
  )
}

export function DashboardMockup() {
  const periodPresets = [
    ['Auj.', false],
    ['2 j.', false],
    ['7 j.', true],
    ['30 j.', false],
  ] as const

  return (
    <div className="dashboard-mockup pointer-events-none flex h-full min-h-0 overflow-hidden rounded-xl select-none">
      <aside className="hidden w-[148px] shrink-0 flex-col border-r border-[#E8EAED] bg-[var(--mock-sidebar)] dark:border-[var(--mock-border)] sm:flex md:w-[168px]">
        <div className="flex h-11 shrink-0 items-center border-b border-[#E8EAED] px-3 dark:border-[var(--mock-border)]">
          <AfterLeadLogo
            className="h-[18px] min-w-0 max-w-full"
            wordmarkClassName="fill-[var(--mock-t-strong)]"
          />
        </div>

        <div className="shrink-0 px-2.5 py-2">
          <div className="flex h-7 items-center gap-1.5 rounded-md border border-[#E8EAED] bg-[var(--mock-canvas)] px-2 dark:border-[var(--mock-border)]">
            <IconSearch />
            <span className="truncate text-[9px] text-[var(--mock-t-muted)]">Rechercher…</span>
          </div>
        </div>

        <nav className="min-h-0 flex-1 overflow-hidden px-2 pb-2" aria-label="Navigation ERP démo">
          {navSections.map((section) => (
            <div key={section.label} className="mb-2.5 last:mb-0">
              <p className="mb-1 px-2 text-[8px] font-medium uppercase tracking-wider text-[var(--mock-t-faint)]">
                {section.label}
              </p>
              <ul className="space-y-0.5">
                {section.items.map((item) => (
                  <li key={item.label}>
                    <div
                      className={`relative flex items-center gap-2 rounded-lg px-2 py-1.5 text-[10px] font-medium ${
                        item.active
                          ? 'text-[#121212] dark:text-[var(--mock-t-strong)]'
                          : 'text-[#525866] dark:text-[var(--mock-t-muted)]'
                      }`}
                    >
                      {item.active ? (
                        <span
                          aria-hidden
                          className="absolute inset-0 rounded-lg bg-[color-mix(in_srgb,var(--brand)_12%,transparent)] ring-1 ring-[color-mix(in_srgb,var(--brand)_18%,transparent)]"
                        />
                      ) : null}
                      <span className="relative shrink-0 opacity-80">{item.icon}</span>
                      <span className="relative truncate">{item.label}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col bg-[var(--mock-canvas)]">
        <header className="shrink-0 border-b border-[#E8EAED] bg-[color-mix(in_srgb,var(--brand)_4%,white)] px-3 py-2 dark:border-[var(--mock-border)] dark:bg-[var(--mock-sidebar)] sm:px-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="truncate text-xs font-semibold text-[var(--mock-t-strong)] sm:text-sm">Dashboard</h2>
              <span className="hidden rounded-md border border-[var(--mock-border)] px-1.5 py-0.5 text-[8px] text-[var(--mock-t-muted)] sm:inline">
                Shopify · Meta
              </span>
            </div>
            <div className="flex items-center gap-1">
              {periodPresets.map(([label, active]) => (
                <span
                  key={label}
                  className={`rounded-md px-2 py-0.5 text-[8px] font-medium sm:text-[9px] ${
                    active
                      ? 'bg-brand text-white shadow-sm'
                      : 'border border-[var(--mock-border)] bg-white text-[var(--mock-t-muted)] dark:bg-[var(--mock-surface)]'
                  }`}
                >
                  {label}
                </span>
              ))}
            </div>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-hidden p-2 sm:p-3">
          <div className="grid h-full grid-rows-[auto_1fr] gap-2">
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 sm:gap-2">
              {kpis.map((kpi, index) => (
                <KpiCard key={kpi.title} {...kpi} theme={KPI_THEMES[index % KPI_THEMES.length]!} />
              ))}
            </div>

            <div className="grid min-h-0 grid-cols-1 gap-1.5 sm:grid-cols-[1.35fr_1fr] sm:gap-2">
              <RevenueChartMock />
              <StatusDonutMock />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
