'use client'

import { useState, type ReactNode } from 'react'

import { AfterLeadLogo } from '@/components/landing/after-lead-logo'

type MockPage =
  | 'dashboard'
  | 'calendar'
  | 'meta-ads'
  | 'commandes'
  | 'confirmations'
  | 'livraison'

type NavItemDef = {
  id: MockPage
  label: string
  icon: React.ReactNode
}

type NavSection = {
  label: string
  items: NavItemDef[]
}

const navSections: NavSection[] = [
  {
    label: 'Overview',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: <IconLayoutDashboard /> },
      { id: 'calendar', label: 'Calendrier', icon: <IconCalendar /> },
    ],
  },
  {
    label: 'Analytics',
    items: [{ id: 'meta-ads', label: 'Meta Ads', icon: <IconMegaphone /> }],
  },
  {
    label: 'Orders',
    items: [
      { id: 'commandes', label: 'All Orders', icon: <IconShoppingCart /> },
      { id: 'confirmations', label: 'Confirmation', icon: <IconPhone /> },
      { id: 'livraison', label: 'Delivery', icon: <IconTruck /> },
    ],
  },
]

const mobileNavItems: { id: MockPage; label: string }[] = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'commandes', label: 'Commandes' },
  { id: 'confirmations', label: 'Confirmations' },
  { id: 'livraison', label: 'Livraison' },
]

const pageTitles: Record<MockPage, string> = {
  dashboard: 'Dashboard',
  calendar: 'Calendrier',
  'meta-ads': 'Meta Ads',
  commandes: 'All Orders',
  confirmations: 'Confirmation',
  livraison: 'Delivery',
}

const kpis = [
  { label: 'Leads', title: 'Total leads', subtitle: 'Leads Shopify sur la période', value: '12 438', nav: 'commandes' as MockPage },
  { label: 'ROAS', title: 'ROAS', subtitle: 'Revenu livré / dépenses pub', value: '×3,42' },
  { label: 'Confirmation', title: 'Taux confirmation', subtitle: 'Leads confirmés / leads COD', value: '68,2 %', nav: 'confirmations' as MockPage },
  { label: 'Livraison', title: 'Taux livraison', subtitle: 'Livrées / expédiées', value: '91,4 %', nav: 'livraison' as MockPage },
  { label: 'Revenu', title: 'Revenu livré', subtitle: 'CA des commandes livrées', value: '48,2K' },
  { label: 'CPL', title: 'Coût / lead', subtitle: 'Pub / total leads', value: '1,24 TND' },
]

const orders = [
  { id: '#4821', client: 'Amira B.', amount: '129 TND', status: 'Confirmée', tone: 'text-[var(--mock-status-emerald)]' },
  { id: '#4820', client: 'Karim M.', amount: '89 TND', status: 'À appeler', tone: 'text-[var(--mock-status-amber)]' },
  { id: '#4819', client: 'Sonia L.', amount: '156 TND', status: 'En préparation', tone: 'text-[var(--mock-status-sky)]' },
  { id: '#4818', client: 'Youssef K.', amount: '74 TND', status: 'Expédiée', tone: 'text-[var(--mock-t-muted)]' },
]

const confirmationQueue = [
  { id: '#4820', phone: '+216 24 ··· 891', status: 'À appeler', tone: 'bg-amber-500/15 text-[var(--mock-status-amber)] ring-amber-500/25' },
  { id: '#4817', phone: '+216 98 ··· 442', status: 'Rappel 14h', tone: 'bg-brand/15 text-brand ring-brand/25' },
  { id: '#4815', phone: '+216 55 ··· 103', status: 'Confirmée', tone: 'bg-emerald-500/15 text-[var(--mock-status-emerald)] ring-emerald-500/25' },
  { id: '#4812', phone: '+216 22 ··· 776', status: 'Annulée', tone: 'bg-[var(--mock-surface)] text-[var(--mock-t-muted)] ring-[var(--mock-border)]' },
]

const deliveries = [
  { id: '#4819', driver: 'Ahmed T.', zone: 'Tunis Nord', status: 'En route', pct: 72 },
  { id: '#4814', driver: 'Sami R.', zone: 'Sousse', status: 'Livré', pct: 100 },
  { id: '#4811', driver: 'Transporteur', zone: 'SFAX', status: 'À emballer', pct: 18 },
]

const metaCampaigns = [
  { name: 'COD · Tunis', spend: '842 TND', roas: '×4.1', leads: '1 204' },
  { name: 'Retargeting 7j', spend: '318 TND', roas: '×2.8', leads: '412' },
  { name: 'Lookalike 2%', spend: '566 TND', roas: '×3.6', leads: '890' },
]

const statusSlices = [
  { label: 'Livrées', pct: 42, color: '#059669' },
  { label: 'Confirmées', pct: 28, color: '#6366F1' },
  { label: 'En cours', pct: 18, color: '#2563EB' },
  { label: 'Retours', pct: 12, color: '#f97316' },
]

const cardClass =
  'rounded-lg border border-[var(--mock-border)] bg-[var(--mock-card)] transition-colors duration-200 hover:border-[var(--mock-border-strong)] hover:bg-[var(--mock-surface-hover)]'

const labelClass =
  'text-[8px] font-medium uppercase tracking-[0.1em] text-[var(--mock-t-muted)] sm:text-[9px]'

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

function IconSearch() {
  return (
    <svg viewBox="0 0 24 24" className="size-3 shrink-0 opacity-40" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  )
}

function SidebarNavButton({
  item,
  active,
  onSelect,
}: {
  item: NavItemDef
  active: boolean
  onSelect: (page: MockPage) => void
}) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(item.id)}
        className={`relative flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[10px] font-medium transition-colors pointer-events-auto ${
          active
            ? 'text-[var(--mock-t-strong)]'
            : 'text-[var(--mock-t-muted)] hover:bg-[var(--mock-nav-hover)]'
        }`}
      >
        {active ? (
          <span
            aria-hidden
            className="absolute inset-0 rounded-lg bg-[color-mix(in_srgb,var(--brand)_12%,transparent)] ring-1 ring-[color-mix(in_srgb,var(--brand)_18%,transparent)]"
          />
        ) : null}
        <span className="relative shrink-0 opacity-80">{item.icon}</span>
        <span className="relative truncate">{item.label}</span>
      </button>
    </li>
  )
}

function KpiCard({
  label,
  title,
  subtitle,
  value,
  onClick,
}: {
  label: string
  title: string
  subtitle: string
  value: string
  onClick?: () => void
}) {
  const Tag = onClick ? 'button' : 'article'

  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      title={`${title} — ${subtitle}`}
      aria-label={`${title} — ${subtitle}`}
      className={`flex h-[52px] min-w-0 flex-col justify-between rounded-xl border border-[var(--mock-border)] bg-[var(--mock-card)] px-2 py-1.5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04),inset_0_1px_0_rgba(255,255,255,0.6)] sm:h-[56px] sm:px-2.5 sm:py-2 dark:shadow-[0_1px_2px_rgba(0,0,0,0.2),inset_0_1px_0_rgba(255,255,255,0.04)] ${
        onClick ? 'pointer-events-auto ' : ''
      }${
        onClick
          ? 'cursor-pointer transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-px hover:border-[color-mix(in_srgb,var(--brand)_28%,var(--mock-border))] hover:shadow-[0_4px_14px_rgba(252,90,49,0.08)]'
          : ''
      }`}
    >
      <p className="truncate text-[7px] font-semibold uppercase tracking-[0.14em] text-[var(--mock-t-muted)] sm:text-[8px]">
        {label}
      </p>
      <p className="truncate text-[13px] font-bold leading-none tabular-nums tracking-tight text-[var(--mock-t-strong)] sm:text-[15px]">
        {value}
      </p>
    </Tag>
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
    <div className={`flex h-full min-h-0 flex-col p-2.5 sm:p-3 ${cardClass}`}>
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
    <div className={`flex h-full min-h-0 flex-col p-2.5 sm:p-3 ${cardClass}`}>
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
          <path d={areaPath} fill="none" stroke="rgb(252,90,49)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    </div>
  )
}

function DashboardPanel({ onNavigate }: { onNavigate: (page: MockPage) => void }) {
  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5 overflow-hidden sm:gap-2">
      <div className="grid shrink-0 grid-cols-2 gap-1 sm:grid-cols-3 sm:gap-1.5 md:grid-cols-6 md:gap-1.5">
        {kpis.map((kpi, index) => (
          <div key={kpi.title} className={`min-w-0 ${index >= 4 ? 'hidden sm:block' : ''}`}>
            <KpiCard
              label={kpi.label}
              title={kpi.title}
              subtitle={kpi.subtitle}
              value={kpi.value}
              onClick={kpi.nav ? () => onNavigate(kpi.nav!) : undefined}
            />
          </div>
        ))}
      </div>
      <div className="hidden min-h-0 flex-1 grid-cols-[1.35fr_1fr] gap-1.5 sm:grid sm:gap-2">
        <RevenueChartMock />
        <button
          type="button"
          onClick={() => onNavigate('confirmations')}
          className="pointer-events-auto min-h-0 cursor-pointer text-left transition-opacity hover:opacity-90"
        >
          <StatusDonutMock />
        </button>
      </div>
    </div>
  )
}

function CommandesPanel() {
  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="mb-2 flex items-center justify-between">
        <p className={labelClass}>Aujourd&apos;hui · 248 commandes</p>
        <span className="rounded-md border border-[var(--mock-border)] px-1.5 py-0.5 text-[8px] text-[var(--mock-t-muted)]">
          Shopify
        </span>
      </div>
      <div className={`overflow-hidden ${cardClass}`}>
        <div className="grid grid-cols-[auto_1fr_auto_auto] gap-2 border-b border-[var(--mock-border)] bg-[var(--mock-surface)] px-2 py-1.5 text-[8px] uppercase tracking-wider text-[var(--mock-t-faint)] sm:px-2.5">
          <span>ID</span>
          <span>Client</span>
          <span>Montant</span>
          <span>Statut</span>
        </div>
        {orders.map((row) => (
          <div
            key={row.id}
            className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-2 border-b border-[var(--mock-border)] px-2 py-1.5 last:border-0 hover:bg-[var(--mock-row-hover)] sm:px-2.5"
          >
            <span className="font-mono text-[9px] text-[var(--mock-t-subtle)]">{row.id}</span>
            <span className="truncate text-[9px] text-[var(--mock-t-body)]">{row.client}</span>
            <span className="font-mono text-[9px] tabular-nums text-[var(--mock-t-muted)]">{row.amount}</span>
            <span className={`text-[8px] font-medium ${row.tone}`}>{row.status}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function ConfirmationsPanel() {
  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="mb-2 flex items-center justify-between">
        <p className={labelClass}>File d&apos;appels · 142 en attente</p>
        <span className="text-[9px] font-medium text-brand">68% FCR</span>
      </div>
      <ul className="space-y-1.5">
        {confirmationQueue.map((row) => (
          <li key={row.id} className={`flex items-center justify-between px-2.5 py-2 ${cardClass}`}>
            <div>
              <p className="font-mono text-[9px] text-[var(--mock-t-subtle)]">{row.id}</p>
              <p className="mt-0.5 font-mono text-[8px] text-[var(--mock-t-muted)]">{row.phone}</p>
            </div>
            <span className={`rounded-full px-2 py-0.5 text-[8px] font-medium ring-1 ${row.tone}`}>{row.status}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function LivraisonPanel() {
  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="mb-2 flex items-center justify-between">
        <p className={labelClass}>Colis actifs · 37</p>
        <span className="text-[9px] font-medium text-[var(--mock-delta-emerald)]">91.4% livrés</span>
      </div>
      <div className="space-y-1.5">
        {deliveries.map((row) => (
          <div key={row.id} className={`p-2.5 ${cardClass}`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-[9px] text-[var(--mock-t-subtle)]">{row.id}</p>
                <p className="mt-0.5 text-[9px] text-[var(--mock-t-body)]">{row.driver}</p>
                <p className="mt-0.5 font-mono text-[8px] text-[var(--mock-t-muted)]">{row.zone}</p>
              </div>
              <span className="text-[8px] font-medium text-brand">{row.status}</span>
            </div>
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-[var(--mock-progress)]">
              <div className="h-full rounded-full bg-brand transition-all duration-500" style={{ width: `${row.pct}%` }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function MetaAdsPanel() {
  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="mb-2 flex items-center justify-between">
        <p className={labelClass}>Campagnes actives · 3</p>
        <span className="text-[9px] text-[var(--mock-t-muted)]">7 jours</span>
      </div>
      <div className={`overflow-hidden ${cardClass}`}>
        <div className="grid grid-cols-[1fr_auto_auto_auto] gap-2 border-b border-[var(--mock-border)] bg-[var(--mock-surface)] px-2 py-1.5 text-[8px] uppercase tracking-wider text-[var(--mock-t-faint)] sm:px-2.5">
          <span>Campagne</span>
          <span>Dépenses</span>
          <span>ROAS</span>
          <span>Leads</span>
        </div>
        {metaCampaigns.map((row) => (
          <div
            key={row.name}
            className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-2 border-b border-[var(--mock-border)] px-2 py-1.5 last:border-0 hover:bg-[var(--mock-row-hover)] sm:px-2.5"
          >
            <span className="truncate text-[9px] text-[var(--mock-t-body)]">{row.name}</span>
            <span className="font-mono text-[9px] tabular-nums text-[var(--mock-t-muted)]">{row.spend}</span>
            <span className="font-mono text-[9px] tabular-nums text-brand">{row.roas}</span>
            <span className="font-mono text-[9px] tabular-nums text-[var(--mock-t-subtle)]">{row.leads}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function CalendarPanel() {
  const days = ['L', 'M', 'M', 'J', 'V', 'S', 'D']
  const cells = Array.from({ length: 28 }, (_, i) => i + 1)

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="mb-2 flex items-center justify-between">
        <p className={labelClass}>Mai 2026</p>
        <span className="text-[9px] text-[var(--mock-t-muted)]">12 livraisons planifiées</span>
      </div>
      <div className={`p-2.5 ${cardClass}`}>
        <div className="grid grid-cols-7 gap-1">
          {days.map((day) => (
            <span key={day} className="text-center text-[8px] font-medium text-[var(--mock-t-faint)]">
              {day}
            </span>
          ))}
          {cells.map((day) => (
            <span
              key={day}
              className={`flex size-5 items-center justify-center rounded text-[8px] tabular-nums sm:size-6 sm:text-[9px] ${
                day === 18
                  ? 'bg-brand font-medium text-white'
                  : day === 12 || day === 22
                    ? 'bg-[var(--mock-surface)] text-[var(--mock-t-body)]'
                    : 'text-[var(--mock-t-muted)]'
              }`}
            >
              {day}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

function MockContent({
  page,
  onNavigate,
}: {
  page: MockPage
  onNavigate: (page: MockPage) => void
}) {
  switch (page) {
    case 'commandes':
      return <CommandesPanel />
    case 'confirmations':
      return <ConfirmationsPanel />
    case 'livraison':
      return <LivraisonPanel />
    case 'meta-ads':
      return <MetaAdsPanel />
    case 'calendar':
      return <CalendarPanel />
    default:
      return <DashboardPanel onNavigate={onNavigate} />
  }
}

export function DashboardMockup() {
  const [page, setPage] = useState<MockPage>('dashboard')

  const periodPresets = [
    ['Auj.', false],
    ['2 j.', false],
    ['7 j.', true],
    ['30 j.', false],
  ] as const

  const showPeriodPresets = page === 'dashboard' || page === 'meta-ads'

  return (
    <div className="dashboard-mockup pointer-events-none flex h-full min-h-0 flex-col overflow-hidden rounded-xl select-none">
      <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-[var(--mock-border)] bg-[var(--mock-sidebar)] p-2 [-ms-overflow-style:none] [scrollbar-width:none] sm:hidden [&::-webkit-scrollbar]:hidden">
        {mobileNavItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setPage(item.id)}
            className={`pointer-events-auto shrink-0 rounded-full px-3 py-1 text-[10px] font-medium transition-colors ${
              page === item.id
                ? 'bg-[color-mix(in_srgb,var(--brand)_14%,transparent)] text-[var(--mock-t-strong)] ring-1 ring-[color-mix(in_srgb,var(--brand)_20%,transparent)]'
                : 'text-[var(--mock-t-muted)] hover:text-[var(--mock-t-body)]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside className="hidden w-[148px] shrink-0 flex-col border-r border-[var(--mock-border)] bg-[var(--mock-sidebar)] sm:flex md:w-[168px]">
          <div className="flex h-11 shrink-0 items-center border-b border-[var(--mock-border)] px-3">
            <AfterLeadLogo className="h-[18px] min-w-0 max-w-full" wordmarkClassName="fill-[var(--mock-t-strong)]" />
          </div>

          <div className="shrink-0 px-2.5 py-2">
            <div className="flex h-7 items-center gap-1.5 rounded-md border border-[var(--mock-border)] bg-[var(--mock-canvas)] px-2">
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
                    <SidebarNavButton
                      key={item.id}
                      item={item}
                      active={page === item.id}
                      onSelect={setPage}
                    />
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col bg-[var(--mock-canvas)]">
          <header className="shrink-0 border-b border-[var(--mock-border)] bg-[var(--mock-toolbar)] px-3 py-2 sm:px-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <h2 className="truncate text-xs font-semibold text-[var(--mock-t-strong)] sm:text-sm">
                  {pageTitles[page]}
                </h2>
                {page === 'dashboard' ? (
                  <span className="hidden rounded-md border border-[var(--mock-border)] px-1.5 py-0.5 text-[8px] text-[var(--mock-t-muted)] sm:inline">
                    Shopify · Meta
                  </span>
                ) : null}
              </div>
              {showPeriodPresets ? (
                <div className="flex items-center gap-1">
                  {periodPresets.map(([label, active]) => (
                    <span
                      key={label}
                      className={`rounded-md px-2 py-0.5 text-[8px] font-medium sm:text-[9px] ${
                        active
                          ? 'bg-brand text-white shadow-sm'
                          : 'border border-[var(--mock-border)] bg-[var(--mock-card)] text-[var(--mock-t-muted)]'
                      }`}
                    >
                      {label}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-hidden p-2 sm:p-3">
            <MockContent page={page} onNavigate={setPage} />
          </div>
        </div>
      </div>
    </div>
  )
}
