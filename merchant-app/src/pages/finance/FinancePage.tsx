import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import {
  Banknote,
  Package,
  Plus,
  Receipt,
  Store,
  Users,
  Wallet,
} from 'lucide-react'
import { LoadingCrossfade, Switch, RefreshIcon } from '@afterlead/ui'

import { ModalBody, ModalFooter, ModalHeader } from '@/components/ui/dialog'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { DatePicker } from '@/components/ui/date-picker'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { SupplierCombobox } from '@/components/finance/SupplierCombobox'
import { SupplierPaymentModal } from '@/components/finance/SupplierPaymentModal'
import { useAuth } from '@/auth/auth-context'
import { StickyTableShell, useStickyTableChrome } from '@/components/layout/StickyTableShell'
import { UrlTabs } from '@/components/layout/UrlTabs'
import {
  buildFinancePayroll,
  createFinanceExpense,
  createFinanceRemittance,
  fetchFinanceCategories,
  fetchFinanceSuppliers,
  fetchFinanceEmployees,
  fetchFinanceExpenses,
  fetchFinanceOverview,
  fetchFinanceReconciliation,
  fetchFinanceRemittances,
  fetchFinanceReports,
  fetchFinanceSettings,
  markFinancePayrollPaid,
  millimesToLabel,
  patchFinanceSettings,
  upsertFinanceEmployee,
  type FinanceOverview,
} from '@/lib/finance-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { REPORT_PAGE_MAX_W } from '@/lib/page-layout'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { useStoreScope } from '@/lib/use-store-scope'
import { useMyAccess } from '@/lib/use-my-access'
import { cn } from '@/lib/utils'
import {
  ChartCard,
  ChartLine,
  type ChartSeriesDef,
} from '@/components/charts'
import {
  Button,
  FINANCE_KPI_GRID,
  FinanceAgingBars,
  FinanceEmpty,
  FinanceField,
  FinanceMatchBadge,
  FinanceMoneyKpi,
  FinanceNetHero,
  FinanceSection,
  FinanceSkeleton,
  FinanceTable,
  financeInputClass,
} from '@/pages/finance/finance-ui'

const FINANCE_SECTIONS = [
  { path: 'vue-ensemble', key: 'finance.overview.title' as const, icon: Wallet },
  { path: 'encaissements', key: 'finance.remittances.title' as const, icon: Banknote },
  { path: 'depenses', key: 'finance.expenses.title' as const, icon: Receipt },
  { path: 'salaires', key: 'finance.payroll.title' as const, icon: Users, payroll: true },
  { path: 'fournisseurs-a-payer', key: 'finance.payables.title' as const, icon: Package },
  { path: 'achats', key: 'finance.payables.title' as const, icon: Package },
  { path: 'rapports', key: 'finance.reports.title' as const, icon: Store },
] as const

type TFn = (k: MessageKey) => string

const FINANCE_TAB_PATHS = [
  'vue-ensemble',
  'encaissements',
  'depenses',
  'salaires',
  'fournisseurs-a-payer',
  'rapports',
] as const

/** `section` pins a panel (deep links / redirects). Prefer `?tab=` on `/app/finance`. */
export function FinancePage({ section: pinned }: { section?: (typeof FINANCE_SECTIONS)[number]['path'] } = {}) {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const { can } = useMyAccess(token)
  const brandFilter = useStoreScope()
  const { section } = useParams()
  const [searchParams] = useSearchParams()
  const fromQuery = searchParams.get('tab')
  const path = pinned ?? (FINANCE_TAB_PATHS.includes(fromQuery as (typeof FINANCE_TAB_PATHS)[number]) ? fromQuery! : null) ?? section ?? 'vue-ensemble'

  const scope = useQueryScope()
  const overviewBoutiqueId = brandFilter.boutiqueId || undefined
  const overviewQ = useQuery({
    queryKey: scope
      ? queryKeys.finance.overview(scope, { boutiqueId: overviewBoutiqueId ?? null })
      : ['finance', 'overview', 'idle'],
    queryFn: () => fetchFinanceOverview(token!, { boutiqueId: overviewBoutiqueId }),
    enabled: Boolean(token && scope),
    placeholderData: keepPreviousData,
  })
  const settingsQ = useQuery({
    queryKey: scope ? queryKeys.finance.settings(scope) : ['finance', 'settings', 'idle'],
    queryFn: () => fetchFinanceSettings(token!).catch(() => ({ payrollVisibleToAdmins: false })),
    enabled: Boolean(token && scope),
  })
  const overview = overviewQ.data ?? null
  const loading = overviewQ.isFetching
  const error = overviewQ.error
    ? overviewQ.error instanceof Error
      ? overviewQ.error.message
      : String(overviewQ.error)
    : null
  const payrollVisible = Boolean(settingsQ.data?.payrollVisibleToAdmins)
  const role = user?.membershipRole
  const payrollAllowed = !settingsQ.data || role === 'OWNER' || (role === 'TENANT_ADMIN' && payrollVisible)
  const [adminsPayrollOverride, setAdminsPayroll] = useState<boolean | null>(null)
  const adminsPayroll = adminsPayrollOverride ?? payrollVisible

  const isOwner = user?.membershipRole === 'OWNER'
  const canManage = can('finance.manage')

  const sections = useMemo(
    () => FINANCE_SECTIONS.filter((tab) => !('payroll' in tab && tab.payroll) || payrollAllowed),
    [payrollAllowed],
  )

  if (!can('finance.view') && user?.membershipRole !== 'OWNER' && user?.membershipRole !== 'TENANT_ADMIN') {
    return <Navigate to="/app" replace />
  }
  if (path === 'achats') {
    return <Navigate to="/app/finance?tab=fournisseurs-a-payer" replace />
  }
  if (!FINANCE_SECTIONS.some((tab) => tab.path === path)) {
    return <Navigate to="/app/finance?tab=vue-ensemble" replace />
  }
  if (path === 'salaires' && !payrollAllowed) {
    return <Navigate to="/app/finance?tab=vue-ensemble" replace />
  }

  // Canonical URL is /app/finance?tab= — keep path-based deep links working via redirect.
  if (!pinned && section && !fromQuery) {
    return <Navigate to={`/app/finance?tab=${path}`} replace />
  }

  const tabDefs = sections
    .filter((s) => s.path !== 'achats')
    .map((s) => ({ id: s.path, label: t(s.key) }))

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-surface-1 p-3 sm:p-4">
      <UrlTabs tabs={tabDefs} className="min-h-0 flex-1 gap-3">
        {(tab) => {
          const panelPath = tab
          const panelMeta = sections.find((x) => x.path === panelPath) ?? sections[0]!
          const PanelIcon = panelMeta.icon
          return (
            <div className="flex h-full min-h-0 flex-1 flex-col">
              <div className="shrink-0 border-b border-neutral-200 px-1 pb-3 dark:border-neutral-800 sm:px-2">
                <div className={cn('mx-auto flex flex-wrap items-start justify-between gap-4', REPORT_PAGE_MAX_W)}>
                  <div className="flex items-center gap-2.5">
                    <span className="flex size-9 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
                      <PanelIcon className="size-4" aria-hidden />
                    </span>
                    <h1 className="text-page-title tracking-tight text-neutral-900 dark:text-neutral-50">
                      {t(panelMeta.key)}
                    </h1>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    {isOwner && panelPath === 'salaires' ? (
                      <label className="flex items-center gap-2.5 rounded-xl border border-surface-border bg-surface-2 px-3 py-2 text-body-md shadow-card">
                        <Switch
                          checked={adminsPayroll}
                          onCheckedChange={async (next) => {
                            if (!token) return
                            setAdminsPayroll(next)
                            await patchFinanceSettings(token, { payrollVisibleToAdmins: next })
                          }}
                        />
                        <span className="max-w-[200px] leading-snug text-neutral-600 dark:text-neutral-300">
                          {t('finance.payroll.adminsToggle')}
                        </span>
                      </label>
                    ) : null}
                    {panelPath === 'vue-ensemble' ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => void overviewQ.refetch({ cancelRefetch: false })}
                      >
                        <RefreshIcon spinning={loading} />
                        {t('home.refresh')}
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>

              <StickyTableShell
                className="min-h-0 flex-1"
                contentClassName={cn('mx-auto flex w-full flex-col gap-4 pt-3', REPORT_PAGE_MAX_W)}
              >
                {error ? (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-body-md text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                    {error}
                  </div>
                ) : null}

                {panelPath === 'vue-ensemble' ? (
                  <OverviewPanel overview={overview} loading={overviewQ.isPending && !overview} t={t} />
                ) : null}
                {panelPath === 'encaissements' && token ? (
                  <RemittancesPanel token={token} canManage={canManage} t={t} />
                ) : null}
                {panelPath === 'depenses' && token ? (
                  <ExpensesPanel token={token} canManage={canManage} t={t} />
                ) : null}
                {panelPath === 'salaires' && token ? (
                  <PayrollPanel token={token} canManage={canManage} t={t} />
                ) : null}
                {(panelPath === 'fournisseurs-a-payer' || panelPath === 'achats') && token ? (
                  <PayablesPanel token={token} canManage={canManage} t={t} />
                ) : null}
                {panelPath === 'rapports' && token ? <ReportsPanel token={token} t={t} /> : null}
              </StickyTableShell>
            </div>
          )
        }}
      </UrlTabs>
    </div>
  )
}

function FinanceMonthlyChart({
  rows,
}: {
  rows: Array<{ day: string; revenue: number; costs: number; net: number }>
}) {
  const { t, locale } = useI18n()
  const series: ChartSeriesDef[] = [
    { key: 'revenue', label: t('finance.chart.revenue'), color: 'var(--chart-blue)' },
    { key: 'costs', label: t('finance.chart.costs'), color: 'var(--chart-muted)' },
    { key: 'net', label: t('finance.chart.net'), color: 'var(--chart-blue-deep)' },
  ]
  return (
    <ChartCard
      title={t('finance.chart.monthlyTitle')}
      series={series}
      data={rows}
      money
      exportName="finance-monthly"
      className="border-0 bg-transparent p-0 shadow-none"
    >
      {({ hiddenKeys }) => (
        <ChartLine data={rows} series={series} money locale={locale} hiddenKeys={hiddenKeys} height={220} />
      )}
    </ChartCard>
  )
}

function OverviewPanel({
  overview,
  loading,
  t,
}: {
  overview: FinanceOverview | null
  loading: boolean
  t: TFn
}) {
  return (
    <LoadingCrossfade loading={loading && !overview} skeleton={<FinanceSkeleton />}>
      {overview ? (
        <OverviewContent overview={overview} t={t} />
      ) : (
        <FinanceSection title={t('finance.overview.title')}>
          <FinanceEmpty title={t('finance.empty.overview')} description={t('finance.empty.overviewDesc')} />
        </FinanceSection>
      )}
    </LoadingCrossfade>
  )
}

function OverviewContent({ overview, t }: { overview: FinanceOverview; t: TFn }) {
  const k = overview.kpis
  const hasActivity =
    k.revenueDelivered.amountMillimes !== 0 ||
    k.expenses.amountMillimes !== 0 ||
    overview.monthly.length > 0

  return (
    <div className="flex flex-col gap-4">
      <FinanceNetHero
        netMillimes={k.net.amountMillimes}
        marginPct={k.marginPct}
        revenueLabel={t('finance.overview.net')}
        marginLabel={t('finance.kpi.margin')}
      />

      <div className={FINANCE_KPI_GRID}>
        <FinanceMoneyKpi label={t('finance.kpi.revenue')} millimes={k.revenueDelivered.amountMillimes} tone="positive" />
        <FinanceMoneyKpi label={t('finance.kpi.collected')} millimes={k.collected.amountMillimes} tone="accent" />
        <FinanceMoneyKpi label={t('finance.kpi.toCollect')} millimes={k.toCollect.amountMillimes} />
        <FinanceMoneyKpi label={t('finance.kpi.cogs')} millimes={k.cogs.amountMillimes} />
        <FinanceMoneyKpi label={t('finance.kpi.shipping')} millimes={k.shippingCosts.amountMillimes} />
        <FinanceMoneyKpi label={t('finance.kpi.expenses')} millimes={k.expenses.amountMillimes} />
        <FinanceMoneyKpi label={t('finance.kpi.payroll')} millimes={k.payroll.amountMillimes} />
        <FinanceMoneyKpi
          label={t('finance.kpi.net')}
          millimes={k.net.amountMillimes}
          tone={k.net.amountMillimes >= 0 ? 'positive' : 'negative'}
          hint={k.marginPct != null ? `${t('finance.kpi.margin')} ${k.marginPct} %` : undefined}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <FinanceSection
          className="lg:col-span-3"
          title={t('finance.overview.monthly')}
          description={t('finance.overview.monthlyDesc')}
        >
          {!hasActivity || overview.monthly.length === 0 ? (
            <FinanceEmpty title={t('finance.empty.overview')} description={t('finance.empty.overviewDesc')} />
          ) : (
            <div className="grid gap-6 lg:grid-cols-2">
              <FinanceMonthlyChart
                rows={overview.monthly.map((r) => ({
                  day: r.month,
                  revenue: r.revenue.amountMillimes / 1000,
                  costs: r.costs.amountMillimes / 1000,
                  net: r.net.amountMillimes / 1000,
                }))}
              />
              <FinanceTable
                headers={[
                  t('finance.col.month'),
                  t('finance.kpi.revenue'),
                  t('finance.col.costs'),
                  t('finance.kpi.net'),
                ]}
              >
                {overview.monthly.map((row) => (
                  <tr key={row.month}>
                    <td className="py-2.5 pe-3 font-medium tabular-nums">{row.month}</td>
                    <td className="py-2.5 pe-3 tabular-nums">{millimesToLabel(row.revenue.amountMillimes)}</td>
                    <td className="py-2.5 pe-3 tabular-nums text-neutral-500">
                      {millimesToLabel(row.costs.amountMillimes)}
                    </td>
                    <td
                      className={cn(
                        'py-2.5 tabular-nums font-medium',
                        row.net.amountMillimes >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400',
                      )}
                    >
                      {millimesToLabel(row.net.amountMillimes)}
                    </td>
                  </tr>
                ))}
              </FinanceTable>
            </div>
          )}
        </FinanceSection>

        <FinanceSection className="lg:col-span-2" title={t('finance.overview.breakdown')}>
          <div className="space-y-5">
            <BreakdownList
              title={t('finance.overview.byBoutique')}
              items={overview.byBoutique.map((b) => ({
                label: b.boutiqueId === 'none' ? '—' : b.boutiqueId.slice(0, 8),
                millimes: b.amountMillimes,
              }))}
            />
            <BreakdownList
              title={t('finance.overview.byChannel')}
              items={overview.byChannel.map((c) => ({
                label: c.channel,
                millimes: c.amountMillimes,
              }))}
            />
          </div>
        </FinanceSection>
      </div>
    </div>
  )
}

function BreakdownList({
  title,
  items,
}: {
  title: string
  items: Array<{ label: string; millimes: number }>
}) {
  const max = Math.max(1, ...items.map((i) => i.millimes))
  if (items.length === 0) {
    return <p className="text-body-md text-neutral-400">—</p>
  }
  return (
    <div>
      <p className="mb-2 text-th uppercase tracking-[0.04em] text-neutral-500">
        {title}
      </p>
      <ul className="space-y-2.5">
        {items.slice(0, 6).map((item) => (
          <li key={item.label}>
            <div className="mb-1 flex items-center justify-between gap-2 text-[12.5px]">
              <span className="truncate font-medium text-neutral-800 dark:text-neutral-100">
                {item.label}
              </span>
              <span className="shrink-0 tabular-nums text-neutral-500">
                {millimesToLabel(item.millimes)}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
              <div
                className="h-full rounded-full bg-neutral-900 transition-[width] duration-500 dark:bg-neutral-200"
                style={{ width: `${Math.min(100, (item.millimes / max) * 100)}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

function RemittancesPanel({
  token,
  canManage,
  t,
}: {
  token: string
  canManage: boolean
  t: TFn
}) {
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([])
  const [summary, setSummary] = useState<Record<string, unknown> | null>(null)
  const [amount, setAmount] = useState('')
  const [reference, setReference] = useState('')
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [busy, setBusy] = useState(false)
  const { boutiqueId: storeId } = useStoreScope()

  const reload = useCallback(async () => {
    const [list, recon] = await Promise.all([
      fetchFinanceRemittances(token, storeId),
      fetchFinanceReconciliation(token, storeId),
    ])
    setRows(list as Array<Record<string, unknown>>)
    setSummary(recon as Record<string, unknown>)
  }, [token, storeId])

  useEffect(() => {
    void reload()
  }, [reload])

  const aging = (summary?.aging ?? {}) as Record<string, number>
  const chrome = useStickyTableChrome()
  const remittanceTitle = t('finance.remittances.title')

  return (
    <div className="flex flex-col gap-4">
      <FinanceAgingBars aging={aging} label={t('finance.remittances.aging')} />

      {canManage ? (
        <FinanceSection title={t('finance.remittances.add')}>
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={async (e) => {
              e.preventDefault()
              setBusy(true)
              try {
                await createFinanceRemittance(token, {
                  date,
                  amountTnd: Number(amount),
                  reference,
                  autoMatch: true,
                })
                setAmount('')
                setReference('')
                await reload()
              } finally {
                setBusy(false)
              }
            }}
          >
            <FinanceField label={t('finance.col.date')}>
              <input type="date" className={financeInputClass} value={date} onChange={(e) => setDate(e.target.value)} />
            </FinanceField>
            <FinanceField label={t('finance.col.amount')}>
              <input
                type="number"
                step="0.001"
                className={financeInputClass}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </FinanceField>
            <FinanceField label={t('finance.col.reference')} className="min-w-[180px] flex-[1.4]">
              <input
                className={financeInputClass}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder={t('financeUi.referencePh')}
              />
            </FinanceField>
            <Button type="submit" disabled={busy}>
              <Plus className="size-3.5" />
              {t('finance.form.add')}
            </Button>
          </form>
        </FinanceSection>
      ) : null}

      {rows.length === 0 ? (
        <FinanceSection title={remittanceTitle}>
          <FinanceEmpty
            icon="banknote"
            title={t('finance.empty.remittances')}
            description={t('finance.empty.remittancesDesc')}
          />
        </FinanceSection>
      ) : (
        <section className="overflow-hidden rounded-xl border border-surface-border bg-surface-2 shadow-card">
          <div className="p-4">
            <FinanceTable
              stickyTop={chrome.stickyTop}
              stickyChromeRef={chrome.stickyChromeRef}
              stickyChromeStuck={chrome.stickyChromeStuck}
              stickyAddon={
                <div
                  ref={chrome.toolbarRowRef}
                  className="-mx-4 -mt-4 border-b border-neutral-100 px-4 py-3.5 dark:border-neutral-800"
                >
                  <h2 className="text-body-md tracking-tight text-neutral-900 dark:text-neutral-50">
                    {remittanceTitle}
                  </h2>
                </div>
              }
              headers={[
                t('finance.col.date'),
                t('finance.col.amount'),
                t('finance.col.reference'),
                t('finance.col.status'),
              ]}
            >
              {rows.map((r) => (
                <tr key={String(r.id)} className="hover:bg-neutral-50/80 dark:hover:bg-neutral-800/40">
                  <td className="py-3 pe-3 tabular-nums text-neutral-600 dark:text-neutral-300">
                    {String(r.date).slice(0, 10)}
                  </td>
                  <td className="py-3 pe-3 font-medium tabular-nums">
                    {millimesToLabel(Number(r.amountMillimes) || 0)}
                  </td>
                  <td className="py-3 pe-3 text-neutral-600 dark:text-neutral-300">
                    {String(r.reference ?? '—')}
                  </td>
                  <td className="py-3">
                    <FinanceMatchBadge status={String(r.matchStatus)} />
                  </td>
                </tr>
              ))}
            </FinanceTable>
          </div>
        </section>
      )}
    </div>
  )
}

function ExpensesPanel({
  token,
  canManage,
  t,
}: {
  token: string
  canManage: boolean
  t: TFn
}) {
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([])
  const [categories, setCategories] = useState<Array<{ id: string; nameFr: string }>>([])
  const [open, setOpen] = useState(false)
  const [amount, setAmount] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [note, setNote] = useState('')
  const [supplierId, setSupplierId] = useState('')
  const [supplierLabel, setSupplierLabel] = useState('')
  const [suppliers, setSuppliers] = useState<Array<{ id: string; name: string }>>([])
  const [busy, setBusy] = useState(false)
  const { boutiqueId: storeId } = useStoreScope()

  const reload = useCallback(async () => {
    const [list, cats] = await Promise.all([
      fetchFinanceExpenses(token, { boutiqueId: storeId }),
      fetchFinanceCategories(token),
    ])
    setRows(list as Array<Record<string, unknown>>)
    const catList = cats as Array<{ id: string; nameFr: string }>
    setCategories(catList)
    if (!categoryId && catList[0]) setCategoryId(catList[0].id)
  }, [token, categoryId, storeId])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    void fetchFinanceSuppliers(token).then((list) => {
      setSuppliers(
        (list as Array<Record<string, unknown>>).map((s) => ({
          id: String(s.id),
          name: String(s.name),
        })),
      )
    })
  }, [token])

  const total = rows.reduce((s, r) => s + (Number(r.amountMillimes) || 0), 0)

  const resetForm = () => {
    setAmount('')
    setNote('')
    setSupplierId('')
    setSupplierLabel('')
    setDate(new Date().toISOString().slice(0, 10))
    if (categories[0]) setCategoryId(categories[0].id)
  }

  const chrome = useStickyTableChrome()
  const expensesTitle = t('finance.expenses.title')
  const expensesDesc = t('finance.expenses.metaHook')

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <FinanceMoneyKpi label={t('finance.kpi.expenses')} millimes={total} />
        <div className="flex h-full flex-col rounded-xl border border-surface-border bg-surface-2 shadow-card p-4">
          <p className="text-body-sm text-neutral-500 dark:text-neutral-400">
            {t('finance.col.category')}
          </p>
          <p className="mt-1 text-display-sm leading-8 tabular-nums text-neutral-900 dark:text-neutral-50">
            {categories.length}
          </p>
          <p className="mt-1 text-body-sm text-neutral-500">{rows.length} écritures</p>
        </div>
      </div>

      {rows.length === 0 ? (
        <FinanceSection
          title={expensesTitle}
          description={expensesDesc}
          actions={
            canManage ? (
              <Button type="button" size="sm" onClick={() => setOpen(true)}>
                <Plus className="size-3.5" />
                {t('finance.expenses.add')}
              </Button>
            ) : null
          }
        >
          <FinanceEmpty
            icon="receipt"
            title={t('finance.empty.expenses')}
            description={t('finance.empty.expensesDesc')}
            action={
              canManage ? (
                <Button type="button" size="sm" onClick={() => setOpen(true)}>
                  <Plus className="size-3.5" />
                  {t('finance.expenses.add')}
                </Button>
              ) : undefined
            }
          />
        </FinanceSection>
      ) : (
        <section className="overflow-hidden rounded-xl border border-surface-border bg-surface-2 shadow-card">
          <div className="p-4">
            <FinanceTable
              stickyTop={chrome.stickyTop}
              stickyChromeRef={chrome.stickyChromeRef}
              stickyChromeStuck={chrome.stickyChromeStuck}
              stickyAddon={
                <div
                  ref={chrome.toolbarRowRef}
                  className="-mx-4 -mt-4 flex flex-wrap items-start justify-between gap-3 border-b border-neutral-100 px-4 py-3.5 dark:border-neutral-800"
                >
                  <div className="min-w-0">
                    <h2 className="text-body-md tracking-tight text-neutral-900 dark:text-neutral-50">
                      {expensesTitle}
                    </h2>
                    <p className="mt-0.5 text-body-sm text-neutral-500 dark:text-neutral-400">{expensesDesc}</p>
                  </div>
                  {canManage ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button type="button" size="sm" onClick={() => setOpen(true)}>
                        <Plus className="size-3.5" />
                        {t('finance.expenses.add')}
                      </Button>
                    </div>
                  ) : null}
                </div>
              }
              headers={[
                t('finance.col.date'),
                t('finance.col.category'),
                t('finance.col.amount'),
                t('finance.col.note'),
              ]}
            >
              {rows.map((r) => (
                <tr key={String(r.id)} className="hover:bg-neutral-50/80 dark:hover:bg-neutral-800/40">
                  <td className="py-3 pe-3 tabular-nums text-neutral-600">{String(r.date).slice(0, 10)}</td>
                  <td className="py-3 pe-3 font-medium">
                    {String((r.category as { nameFr?: string } | undefined)?.nameFr ?? '')}
                  </td>
                  <td className="py-3 pe-3 tabular-nums font-medium">
                    {millimesToLabel(Number(r.amountMillimes) || 0)}
                  </td>
                  <td className="py-3 text-neutral-500">{String(r.note ?? '—')}</td>
                </tr>
              ))}
            </FinanceTable>
          </div>
        </section>
      )}

      <Sheet
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) resetForm()
        }}
      >
        <SheetContent side="right" showCloseButton={false} className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
          <ModalHeader
            title={t('finance.expenses.add')}
            description={t('finance.expenses.metaHook')}
            onClose={() => setOpen(false)}
          />
          <form
            className="flex min-h-0 flex-1 flex-col"
            onSubmit={async (e) => {
              e.preventDefault()
              setBusy(true)
              try {
                await createFinanceExpense(token, {
                  date,
                  categoryId,
                  amountTnd: Number(amount),
                  note,
                  ...(supplierId ? { supplierId } : {}),
                  ...(supplierLabel.trim() ? { supplier: supplierLabel.trim() } : {}),
                  // New expense lands in the active store; « Toutes » = shared (no store).
                  ...(storeId ? { boutiqueId: storeId } : {}),
                })
                resetForm()
                setOpen(false)
                await reload()
              } finally {
                setBusy(false)
              }
            }}
          >
            <ModalBody className="flex flex-1 flex-col gap-4">
              <FinanceField label={t('finance.col.date')} className="min-w-0 flex-none">
                <DatePicker value={date} onChange={setDate} />
              </FinanceField>
              <FinanceField label={t('finance.col.category')} className="min-w-0 flex-none">
                <Select value={categoryId || undefined} onValueChange={setCategoryId}>
                  <SelectTrigger className="h-9 w-full">
                    <SelectValue placeholder={t('supplier.choose')} />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.nameFr}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FinanceField>
              <FinanceField label={t('finance.col.amount')} className="min-w-0 flex-none">
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  className={financeInputClass}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
              </FinanceField>
              <FinanceField label={t('supplier.expense.picker')} className="min-w-0 flex-none">
                <SupplierCombobox
                  value={supplierId}
                  options={suppliers}
                  onChange={setSupplierId}
                  noneLabel={t('supplier.expense.pickerNone')}
                  createLabel={t('supplier.expense.createSupplier')}
                />
              </FinanceField>
              <FinanceField label={t('supplier.expense.fallback')} className="min-w-0 flex-none">
                <input
                  className={financeInputClass}
                  value={supplierLabel}
                  onChange={(e) => setSupplierLabel(e.target.value)}
                  placeholder={t('supplier.expense.fallback')}
                />
              </FinanceField>
              <FinanceField label={t('finance.col.note')} className="min-w-0 flex-none">
                <textarea
                  className={cn(financeInputClass, 'h-24 resize-none py-2')}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={3}
                />
              </FinanceField>
            </ModalBody>
            <ModalFooter
              cancelLabel={t('common.cancel')}
              onCancel={() => setOpen(false)}
              confirmLabel={busy ? t('common.saving') : t('finance.form.add')}
              confirmType="submit"
              confirmDisabled={busy || !amount || !categoryId}
              confirmLoading={busy}
            />
          </form>
        </SheetContent>
      </Sheet>
    </div>
  )
}

function PayrollPanel({
  token,
  canManage,
  t,
}: {
  token: string
  canManage: boolean
  t: TFn
}) {
  const [employees, setEmployees] = useState<Array<Record<string, unknown>>>([])
  const [name, setName] = useState('')
  const [salary, setSalary] = useState('')
  const [run, setRun] = useState<Record<string, unknown> | null>(null)
  const [busy, setBusy] = useState(false)
  const period = useMemo(() => {
    const d = new Date()
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`
  }, [])

  const reload = useCallback(async () => {
    setEmployees((await fetchFinanceEmployees(token)) as Array<Record<string, unknown>>)
  }, [token])

  useEffect(() => {
    void reload()
  }, [reload])

  const lines = (run?.lines as Array<Record<string, unknown>> | undefined) ?? []
  const chrome = useStickyTableChrome()
  const payrollSheetTitle = t('finance.payroll.sheet')

  return (
    <div className="flex flex-col gap-4">
      {canManage ? (
        <FinanceSection
          title={t('finance.payroll.addEmployee')}
          actions={
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  try {
                    setRun((await buildFinancePayroll(token, period)) as Record<string, unknown>)
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                {t('finance.payroll.build')}
              </Button>
              {run?.id ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true)
                    try {
                      setRun((await markFinancePayrollPaid(token, String(run.id))) as Record<string, unknown>)
                    } finally {
                      setBusy(false)
                    }
                  }}
                >
                  {t('finance.payroll.markPaid')}
                </Button>
              ) : null}
            </div>
          }
        >
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={async (e) => {
              e.preventDefault()
              setBusy(true)
              try {
                await upsertFinanceEmployee(token, {
                  fullName: name,
                  monthlySalaryMillimes: Math.round(Number(salary) * 1000),
                  startDate: period,
                })
                setName('')
                setSalary('')
                await reload()
              } finally {
                setBusy(false)
              }
            }}
          >
            <FinanceField label={t('finance.payroll.name')} className="min-w-[200px]">
              <input
                className={financeInputClass}
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </FinanceField>
            <FinanceField label={t('finance.payroll.salary')}>
              <input
                type="number"
                step="0.001"
                className={financeInputClass}
                value={salary}
                onChange={(e) => setSalary(e.target.value)}
                required
              />
            </FinanceField>
            <Button type="submit" disabled={busy}>
              <Plus className="size-3.5" />
              {t('finance.form.add')}
            </Button>
          </form>
        </FinanceSection>
      ) : null}

      <FinanceSection title={t('finance.payroll.title')}>
        {employees.length === 0 ? (
          <FinanceEmpty
            icon="users"
            title={t('finance.empty.employees')}
            description={t('finance.empty.employeesDesc')}
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {employees.map((e) => (
              <div
                key={String(e.id)}
                className="rounded-xl border border-neutral-200 bg-neutral-50/60 p-4 dark:border-neutral-700 dark:bg-neutral-950/40"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-body-md text-neutral-900 dark:text-neutral-50">
                      {String(e.fullName)}
                    </p>
                    <p className="mt-0.5 text-label-sm text-neutral-500">
                      {String(e.roleLabel ?? '—')}
                    </p>
                  </div>
                  <span className="rounded-full bg-white px-2 py-0.5 text-body-xs text-neutral-600 shadow-sm dark:bg-neutral-800 dark:text-neutral-300">
                    {e.active === false ? t('financeUi.inactive') : t('financeUi.active')}
                  </span>
                </div>
                <p className="mt-3 text-chart-value tabular-nums tracking-tight">
                  {millimesToLabel(Number(e.monthlySalaryMillimes) || 0)}
                </p>
                <p className="text-body-xs text-neutral-500">{t('finance.payroll.salary')}</p>
              </div>
            ))}
          </div>
        )}
      </FinanceSection>

      {lines.length > 0 ? (
        <section className="overflow-hidden rounded-xl border border-surface-border bg-surface-2 shadow-card">
          <div className="p-4">
            <FinanceTable
              stickyTop={chrome.stickyTop}
              stickyChromeRef={chrome.stickyChromeRef}
              stickyChromeStuck={chrome.stickyChromeStuck}
              stickyAddon={
                <div
                  ref={chrome.toolbarRowRef}
                  className="-mx-4 -mt-4 border-b border-neutral-100 px-4 py-3.5 dark:border-neutral-800"
                >
                  <h2 className="text-body-md tracking-tight text-neutral-900 dark:text-neutral-50">
                    {payrollSheetTitle}
                  </h2>
                </div>
              }
              headers={[
                t('finance.payroll.name'),
                t('finance.payroll.base'),
                t('finance.payroll.commissions'),
                t('finance.payroll.bonus'),
                t('finance.payroll.advances'),
                t('finance.payroll.net'),
              ]}
            >
              {lines.map((line) => {
              const emp = line.employee as { fullName?: string } | undefined
              const breakdown = line.breakdownJson as
                | { upsellPoints?: number; upsellBonusMillimes?: number }
                | null
                | undefined
              const hasUpsell =
                Number(breakdown?.upsellBonusMillimes ?? 0) > 0 ||
                Number(breakdown?.upsellPoints ?? 0) > 0
              return (
                <tr key={String(line.id)}>
                  <td className="py-3 pe-3 font-medium">{emp?.fullName ?? '—'}</td>
                  <td className="py-3 pe-3 tabular-nums">{millimesToLabel(Number(line.baseMillimes) || 0)}</td>
                  <td className="py-3 pe-3 tabular-nums">
                    {millimesToLabel(Number(line.commissionsMillimes) || 0)}
                  </td>
                  <td className="py-3 pe-3 tabular-nums">
                    {millimesToLabel(Number(line.bonusMillimes) || 0)}
                    {hasUpsell ? (
                      <span
                        className="mt-0.5 block text-body-xs font-normal text-neutral-500"
                        title={t('finance.payroll.upsellBonusHint')}
                      >
                        {t('finance.payroll.upsellBonusHint')}
                        {breakdown?.upsellPoints != null
                          ? ` · ${Math.round(Number(breakdown.upsellPoints))} pts`
                          : ''}
                      </span>
                    ) : null}
                  </td>
                  <td className="py-3 pe-3 tabular-nums text-red-600 dark:text-red-400">
                    −{millimesToLabel(Number(line.advancesMillimes) || 0)}
                  </td>
                  <td className="py-3 font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {millimesToLabel(Number(line.netMillimes) || 0)}
                  </td>
                </tr>
              )
              })}
            </FinanceTable>
          </div>
        </section>
      ) : null}
    </div>
  )
}

function PayablesPanel({
  token,
  canManage,
  t,
}: {
  token: string
  canManage: boolean
  t: TFn
}) {
  const navigate = useNavigate()
  const [payables, setPayables] = useState<{
    suppliers: Array<Record<string, unknown>>
    aging: Record<string, { amountMillimes: number }>
  } | null>(null)
  const [paymentOpen, setPaymentOpen] = useState(false)

  const reload = useCallback(async () => {
    const { fetchFinancePayables } = await import('@/lib/finance-api')
    setPayables(await fetchFinancePayables(token))
  }, [token])

  useEffect(() => {
    void reload()
  }, [reload])

  const chrome = useStickyTableChrome()
  const payablesTitle = t('finance.payables.title')

  if (!payables) return <FinanceSkeleton />

  const suppliers = payables.suppliers
  const totalOwed = suppliers.reduce(
    (s, row) => s + (Number((row.owed as { amountMillimes?: number })?.amountMillimes) || 0),
    0,
  )
  const totalPaid = suppliers.reduce(
    (s, row) => s + (Number((row.paid as { amountMillimes?: number })?.amountMillimes) || 0),
    0,
  )
  const totalReceived = suppliers.reduce(
    (s, row) => s + (Number((row.received as { amountMillimes?: number })?.amountMillimes) || 0),
    0,
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <FinanceMoneyKpi label={t('finance.payables.received')} millimes={totalReceived} />
        <FinanceMoneyKpi label={t('finance.purchases.paid')} millimes={totalPaid} tone="positive" />
        <FinanceMoneyKpi
          label={t('finance.purchases.owed')}
          millimes={totalOwed}
          tone={totalOwed > 0 ? 'negative' : 'neutral'}
        />
      </div>

      <FinanceSection title={t('finance.payables.aging')}>
        <FinanceAgingBars
          label={t('finance.payables.agingDays')}
          aging={{
            '0-7': Math.round((payables.aging['0-7']?.amountMillimes ?? 0) / 1000),
            '8-15': Math.round((payables.aging['8-15']?.amountMillimes ?? 0) / 1000),
            '16-30': Math.round((payables.aging['16-30']?.amountMillimes ?? 0) / 1000),
            '30+': Math.round((payables.aging['30+']?.amountMillimes ?? 0) / 1000),
          }}
        />
      </FinanceSection>

      {canManage ? (
        <div className="flex justify-end">
          <Button type="button" onClick={() => setPaymentOpen(true)}>
            <Plus className="size-3.5" />
            {t('finance.payables.recordPayment')}
          </Button>
        </div>
      ) : null}

      {suppliers.length === 0 ? (
        <FinanceSection title={payablesTitle}>
          <FinanceEmpty
            icon="package"
            title={t('finance.empty.suppliers')}
            description={t('finance.empty.suppliersDesc')}
          />
        </FinanceSection>
      ) : (
        <section className="overflow-hidden rounded-xl border border-surface-border bg-surface-2 shadow-card">
          <div className="p-4">
            <FinanceTable
              stickyTop={chrome.stickyTop}
              stickyChromeRef={chrome.stickyChromeRef}
              stickyChromeStuck={chrome.stickyChromeStuck}
              stickyAddon={
                <div
                  ref={chrome.toolbarRowRef}
                  className="-mx-4 -mt-4 border-b border-neutral-100 px-4 py-3.5 dark:border-neutral-800"
                >
                  <h2 className="text-body-md tracking-tight text-neutral-900 dark:text-neutral-50">
                    {payablesTitle}
                  </h2>
                </div>
              }
              headers={[
                t('finance.purchases.supplier'),
                t('finance.payables.received'),
                t('finance.purchases.paid'),
                t('finance.purchases.owed'),
              ]}
            >
              {suppliers.map((s) => {
              const owedMillimes =
                Number((s.owed as { amountMillimes?: number })?.amountMillimes) || 0
              return (
                <tr
                  key={String(s.id)}
                  className="cursor-pointer hover:bg-neutral-50/80 dark:hover:bg-neutral-800/40"
                  onClick={() => navigate(`/app/products/achats/fournisseurs/${String(s.id)}`)}
                >
                  <td className="py-3 pe-3 font-medium">
                    <Link
                      to={`/app/products/achats/fournisseurs/${String(s.id)}`}
                      className="hover:underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {String(s.name)}
                    </Link>
                  </td>
                  <td className="py-3 pe-3 tabular-nums">
                    {millimesToLabel(
                      Number((s.received as { amountMillimes?: number })?.amountMillimes) || 0,
                    )}
                  </td>
                  <td className="py-3 pe-3 tabular-nums text-emerald-700 dark:text-emerald-400">
                    {millimesToLabel(
                      Number((s.paid as { amountMillimes?: number })?.amountMillimes) || 0,
                    )}
                  </td>
                  <td
                    className={cn(
                      'py-3 tabular-nums font-medium',
                      owedMillimes > 0 ? 'text-red-600 dark:text-red-400' : undefined,
                    )}
                  >
                    {millimesToLabel(owedMillimes)}
                  </td>
                </tr>
              )
              })}
            </FinanceTable>
          </div>
        </section>
      )}

      {canManage ? (
        <SupplierPaymentModal
          open={paymentOpen}
          onOpenChange={setPaymentOpen}
          token={token}
          onSaved={reload}
        />
      ) : null}
    </div>
  )
}

function ReportsPanel({ token, t }: { token: string; t: TFn }) {
  const [data, setData] = useState<Record<string, unknown> | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    void fetchFinanceReports(token)
      .then((d) => setData(d as Record<string, unknown>))
      .finally(() => setLoading(false))
  }, [token])

  if (loading) return <FinanceSkeleton />
  if (!data) {
    return (
      <FinanceSection title={t('finance.reports.cashTitle')}>
        <FinanceEmpty title={t('finance.empty.reports')} />
      </FinanceSection>
    )
  }

  const cash = data.cashFlow as {
    in: { amountMillimes: number }
    outExpenses: { amountMillimes: number }
    outPurchases: { amountMillimes: number }
    outSalaries: { amountMillimes: number }
    net: { amountMillimes: number }
  }

  const outTotal =
    cash.outExpenses.amountMillimes +
    cash.outPurchases.amountMillimes +
    cash.outSalaries.amountMillimes

  return (
    <div className="flex flex-col gap-4">
      <FinanceNetHero
        netMillimes={cash.net.amountMillimes}
        marginPct={
          cash.in.amountMillimes > 0
            ? Math.round((cash.net.amountMillimes / cash.in.amountMillimes) * 1000) / 10
            : null
        }
        revenueLabel={t('finance.reports.cashNet')}
        marginLabel={t('finance.kpi.margin')}
      />

      <div className={FINANCE_KPI_GRID}>
        <FinanceMoneyKpi label={t('finance.reports.cashIn')} millimes={cash.in.amountMillimes} tone="positive" />
        <FinanceMoneyKpi label={t('finance.reports.cashOutExpenses')} millimes={cash.outExpenses.amountMillimes} />
        <FinanceMoneyKpi label={t('finance.reports.cashOutPurchases')} millimes={cash.outPurchases.amountMillimes} />
        <FinanceMoneyKpi label={t('finance.reports.cashOutSalaries')} millimes={cash.outSalaries.amountMillimes} />
      </div>

      <FinanceSection title={t('finance.reports.cashTitle')} description={t('finance.reports.cashDesc')}>
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-3">
            <FlowBar label={t('finance.reports.cashIn')} value={cash.in.amountMillimes} max={Math.max(cash.in.amountMillimes, outTotal, 1)} color="#16a34a" />
            <FlowBar label={t('finance.reports.cashOutExpenses')} value={cash.outExpenses.amountMillimes} max={Math.max(cash.in.amountMillimes, outTotal, 1)} color="#a3a3a3" />
            <FlowBar label={t('finance.reports.cashOutPurchases')} value={cash.outPurchases.amountMillimes} max={Math.max(cash.in.amountMillimes, outTotal, 1)} color="#737373" />
            <FlowBar label={t('finance.reports.cashOutSalaries')} value={cash.outSalaries.amountMillimes} max={Math.max(cash.in.amountMillimes, outTotal, 1)} color="#525252" />
          </div>
          <div className="flex flex-col justify-center rounded-xl border border-dashed border-neutral-200 bg-neutral-50/50 p-6 dark:border-neutral-700 dark:bg-neutral-950/30">
            <p className="text-th uppercase tracking-[0.05em] text-neutral-500">
              {t('finance.reports.cashNet')}
            </p>
            <p
              className={cn(
                'mt-2 text-display-sm tabular-nums tracking-tight',
                cash.net.amountMillimes >= 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400',
              )}
            >
              {millimesToLabel(cash.net.amountMillimes)}
            </p>
          </div>
        </div>
      </FinanceSection>
    </div>
  )
}

function FlowBar({
  label,
  value,
  max,
  color,
}: {
  label: string
  value: number
  max: number
  color: string
}) {
  return (
    <div>
      <div className="mb-1 flex justify-between gap-2 text-[12.5px]">
        <span className="font-medium text-neutral-700 dark:text-neutral-200">{label}</span>
        <span className="tabular-nums text-neutral-500">{millimesToLabel(value)}</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
        <div
          className="h-full rounded-full transition-[width] duration-500"
          style={{ width: `${Math.min(100, Math.max(2, (value / max) * 100))}%`, background: color }}
        />
      </div>
    </div>
  )
}
