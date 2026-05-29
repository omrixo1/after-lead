'use client'

import { useState, type ReactNode } from 'react'

type MockPage = 'dashboard' | 'commandes' | 'confirmations' | 'livraison'

const navItems: { id: MockPage; label: string }[] = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'commandes', label: 'Commandes' },
  { id: 'confirmations', label: 'Confirmations' },
  { id: 'livraison', label: 'Livraison' },
]

const pageTitles: Record<MockPage, string> = {
  dashboard: 'Analytics',
  commandes: 'Commandes',
  confirmations: 'Confirmations COD',
  livraison: 'Livraison',
}

const metrics = [
  { label: 'Leads', value: '12.4K', delta: '+18%' },
  { label: 'ROAS', value: '3.42×', delta: '+0.4' },
  { label: 'FCR', value: '68.2%', delta: '+5' },
  { label: 'Livraison', value: '91.4%', delta: '+2.1%' },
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

const sparklinePoints =
  'M0,48 L40,38 L80,42 L120,28 L160,32 L200,18 L240,22 L280,8 L320,14 L360,4'

const cardClass =
  'rounded-lg border border-[var(--mock-border)] bg-[var(--mock-surface)] transition-colors duration-200 hover:border-[var(--mock-border-strong)] hover:bg-[var(--mock-surface-hover)]'

const labelClass = 'font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--mock-t-muted)]'

function NavButton({
  label,
  active,
  onClick,
}: {
  label: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full rounded-md px-2.5 py-1.5 text-left text-[11px] font-medium tracking-tight transition-colors ${
        active
          ? 'bg-[var(--mock-nav-active)] text-[var(--mock-t-strong)] ring-1 ring-[var(--mock-border)]'
          : 'text-[var(--mock-t-muted)] hover:bg-[var(--mock-nav-hover)] hover:text-[var(--mock-t-body)]'
      }`}
    >
      {label}
    </button>
  )
}

const MOCKUP_BODY_CLASS = 'h-[220px] overflow-hidden sm:h-[248px] md:h-[280px]'

function PanelShell({ children }: { children: ReactNode }) {
  return <div className={MOCKUP_BODY_CLASS}>{children}</div>
}

function DashboardPanel({ onNavigate }: { onNavigate: (page: MockPage) => void }) {
  return (
    <PanelShell>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {metrics.map((m) => {
          const targetPage: MockPage | null =
            m.label === 'Livraison'
              ? 'livraison'
              : m.label === 'FCR'
                ? 'confirmations'
                : m.label === 'Leads'
                  ? 'commandes'
                  : null

          return (
            <button
              key={m.label}
              type="button"
              onClick={targetPage ? () => onNavigate(targetPage) : undefined}
              className={`cursor-pointer px-3 py-2.5 text-left ${cardClass}`}
            >
              <p className={labelClass}>{m.label}</p>
              <p className="mt-1 text-lg font-medium tabular-nums tracking-tight text-[var(--mock-t-strong)] sm:text-xl">
                {m.value}
              </p>
              <p className="mt-0.5 font-mono text-[10px] text-[var(--mock-delta-emerald)]">{m.delta}</p>
            </button>
          )
        })}
      </div>

      <button type="button" className={`mt-3 w-full cursor-pointer p-3 text-left sm:mt-4 sm:p-4 ${cardClass}`}>
        <div className="flex items-baseline justify-between gap-4">
          <p className={labelClass}>ROAS · 30 jours</p>
          <p className="font-mono text-xs tabular-nums text-brand">3.42×</p>
        </div>
        <div className="relative mt-3 h-14 sm:h-16">
          <svg viewBox="0 0 360 52" className="h-full w-full" preserveAspectRatio="none" aria-hidden>
            <defs>
              <linearGradient id="hero-spark-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="rgb(252,90,49)" stopOpacity="0.25" />
                <stop offset="100%" stopColor="rgb(252,90,49)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={`${sparklinePoints} L360,52 L0,52 Z`} fill="url(#hero-spark-fill)" />
            <path
              d={sparklinePoints}
              fill="none"
              stroke="rgb(252,90,49)"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </button>

      <button
        type="button"
        onClick={() => onNavigate('confirmations')}
        className={`mt-3 flex w-full cursor-pointer items-center justify-between px-3 py-2.5 sm:mt-4 ${cardClass}`}
      >
        <span className={labelClass}>Confirmations live</span>
        <span className="flex items-center gap-2">
          <span className="size-1.5 rounded-full bg-brand" aria-hidden />
          <span className="font-mono text-sm tabular-nums text-[var(--mock-t-strong)]">847</span>
        </span>
      </button>
    </PanelShell>
  )
}

function CommandesPanel() {
  return (
    <PanelShell>
      <div className="mb-3 flex items-center justify-between">
        <p className={labelClass}>Aujourd&apos;hui · 248 commandes</p>
        <span className="rounded-full border border-[var(--mock-border)] px-2 py-0.5 font-mono text-[10px] text-[var(--mock-t-muted)]">
          Shopify
        </span>
      </div>
      <div className="overflow-x-auto rounded-lg border border-[var(--mock-border)]">
        <div className="min-w-[280px]">
          <div className={`grid grid-cols-[auto_1fr_auto_auto] gap-2 border-b border-[var(--mock-border)] bg-[var(--mock-surface)] px-2.5 py-2 font-mono text-[9px] uppercase tracking-wider text-[var(--mock-t-faint)] sm:gap-3 sm:px-3`}>
            <span>ID</span>
            <span>Client</span>
            <span>Montant</span>
            <span>Statut</span>
          </div>
          {orders.map((row) => (
            <div
              key={row.id}
              className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-2 border-b border-[var(--mock-border)] px-2.5 py-2 last:border-0 hover:bg-[var(--mock-row-hover)] sm:gap-3 sm:px-3 sm:py-2.5"
            >
              <span className="font-mono text-[10px] text-[var(--mock-t-subtle)] sm:text-[11px]">{row.id}</span>
              <span className="truncate text-[11px] text-[var(--mock-t-body)] sm:text-xs">{row.client}</span>
              <span className="font-mono text-[10px] tabular-nums text-[var(--mock-t-muted)] sm:text-[11px]">{row.amount}</span>
              <span className={`text-[9px] font-medium sm:text-[10px] ${row.tone}`}>{row.status}</span>
            </div>
          ))}
        </div>
      </div>
    </PanelShell>
  )
}

function ConfirmationsPanel() {
  return (
    <PanelShell>
      <div className="mb-3 flex items-center justify-between">
        <p className={labelClass}>File d&apos;appels · 142 en attente</p>
        <span className="font-mono text-[10px] text-brand">68% FCR</span>
      </div>
      <ul className="space-y-2">
        {confirmationQueue.map((row) => (
          <li
            key={row.id}
            className={`flex items-center justify-between px-3 py-2.5 ${cardClass}`}
          >
            <div>
              <p className="font-mono text-[11px] text-[var(--mock-t-subtle)]">{row.id}</p>
              <p className="mt-0.5 font-mono text-[10px] text-[var(--mock-t-muted)]">{row.phone}</p>
            </div>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ${row.tone}`}>
              {row.status}
            </span>
          </li>
        ))}
      </ul>
    </PanelShell>
  )
}

function LivraisonPanel() {
  return (
    <PanelShell>
      <div className="mb-3 flex items-center justify-between">
        <p className={labelClass}>Colis actifs · 37</p>
        <span className="font-mono text-[10px] text-[var(--mock-delta-emerald)]">91.4% livrés</span>
      </div>
      <div className="space-y-3">
        {deliveries.map((row) => (
          <div key={row.id} className={`p-3 ${cardClass}`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-[11px] text-[var(--mock-t-subtle)]">{row.id}</p>
                <p className="mt-1 text-xs text-[var(--mock-t-body)]">{row.driver}</p>
                <p className="mt-0.5 font-mono text-[10px] text-[var(--mock-t-muted)]">{row.zone}</p>
              </div>
              <span className="text-[10px] font-medium text-brand">{row.status}</span>
            </div>
            <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-[var(--mock-progress)]">
              <div
                className="h-full rounded-full bg-brand transition-all duration-500"
                style={{ width: `${row.pct}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </PanelShell>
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
    default:
      return <DashboardPanel onNavigate={onNavigate} />
  }
}

export function DashboardMockup() {
  const [page, setPage] = useState<MockPage>('dashboard')

  return (
    <div className="dashboard-mockup pointer-events-auto flex h-[308px] flex-col overflow-hidden rounded-xl bg-[var(--mock-bg)] select-none sm:h-[348px] md:h-[388px]">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--mock-border)] px-3 py-2 sm:px-5 sm:py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="size-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
          <span className="truncate font-mono text-[9px] tracking-wider text-[var(--mock-t-muted)] sm:text-[11px]">
            app.afterlead.io
          </span>
        </div>
        <span className="shrink-0 truncate font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--mock-t-dim)] sm:text-[10px] sm:tracking-[0.18em]">
          {pageTitles[page]}
        </span>
      </div>

      <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-[var(--mock-border)] p-2 [-ms-overflow-style:none] [scrollbar-width:none] sm:hidden [&::-webkit-scrollbar]:hidden">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setPage(item.id)}
            className={`shrink-0 rounded-full px-3 py-1 font-mono text-[10px] transition-colors ${
              page === item.id
                ? 'bg-[var(--mock-nav-active)] text-[var(--mock-t-strong)]'
                : 'text-[var(--mock-t-muted)] hover:text-[var(--mock-t-body)]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-px bg-[var(--mock-grid)] sm:grid-cols-[minmax(0,220px)_1fr]">
        <div className="hidden min-h-0 bg-[var(--mock-bg)] p-3 sm:block sm:p-4">
          <nav className="space-y-1" aria-label="Navigation démo dashboard">
            {navItems.map((item) => (
              <NavButton
                key={item.id}
                label={item.label}
                active={page === item.id}
                onClick={() => setPage(item.id)}
              />
            ))}
          </nav>
        </div>

        <div className="min-h-0 min-w-0 overflow-hidden bg-[var(--mock-bg)] p-3 sm:p-5">
          <MockContent page={page} onNavigate={setPage} />
        </div>
      </div>
    </div>
  )
}
