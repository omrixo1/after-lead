import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { Wallet } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import {
  buildFinancePayroll,
  createFinanceExpense,
  createFinanceRemittance,
  createFinanceSupplier,
  fetchFinanceCategories,
  fetchFinanceEmployees,
  fetchFinanceExpenses,
  fetchFinanceOverview,
  fetchFinanceReconciliation,
  fetchFinanceRemittances,
  fetchFinanceReports,
  fetchFinanceSettings,
  fetchFinanceSuppliers,
  markFinancePayrollPaid,
  millimesToLabel,
  patchFinanceSettings,
  upsertFinanceEmployee,
  type FinanceOverview,
} from '@/lib/finance-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useMyAccess } from '@/lib/use-my-access'
import { cn } from '@/lib/utils'

const FINANCE_TABS = [
  { path: 'vue-ensemble', key: 'finance.overview.title' },
  { path: 'encaissements', key: 'finance.remittances.title' },
  { path: 'depenses', key: 'finance.expenses.title' },
  { path: 'salaires', key: 'finance.payroll.title', payroll: true },
  { path: 'achats', key: 'finance.purchases.title' },
  { path: 'rapports', key: 'finance.reports.title' },
] as const

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-[10px] border border-neutral-200 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-neutral-950">
      <div className="text-[12px] font-medium text-neutral-500">{label}</div>
      <div className="mt-1 text-[20px] font-semibold tracking-tight text-neutral-900 dark:text-neutral-50">
        {value}
      </div>
      {hint ? <div className="mt-0.5 text-[11px] text-neutral-400">{hint}</div> : null}
    </div>
  )
}

export function FinancePage() {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const { can } = useMyAccess(token)
  const { section } = useParams()
  const path = section ?? 'vue-ensemble'

  const [overview, setOverview] = useState<FinanceOverview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [payrollAllowed, setPayrollAllowed] = useState(true)
  const [adminsPayroll, setAdminsPayroll] = useState(false)

  const isOwner = user?.membershipRole === 'OWNER'
  const canManage = can('finance.manage')

  const loadOverview = useCallback(async () => {
    if (!token) return
    setLoading(true)
    setError(null)
    try {
      const [ov, settings] = await Promise.all([
        fetchFinanceOverview(token, {}),
        fetchFinanceSettings(token).catch(() => ({ payrollVisibleToAdmins: false })),
      ])
      setOverview(ov)
      setAdminsPayroll(Boolean(settings.payrollVisibleToAdmins))
      const role = user?.membershipRole
      setPayrollAllowed(
        role === 'OWNER' || (role === 'TENANT_ADMIN' && Boolean(settings.payrollVisibleToAdmins)),
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }, [token, user?.membershipRole])

  useEffect(() => {
    void loadOverview()
  }, [loadOverview])

  const tabs = useMemo(
    () => FINANCE_TABS.filter((tab) => !('payroll' in tab && tab.payroll) || payrollAllowed),
    [payrollAllowed],
  )

  if (!can('finance.view') && user?.membershipRole !== 'OWNER' && user?.membershipRole !== 'TENANT_ADMIN') {
    return <Navigate to="/app" replace />
  }

  if (!FINANCE_TABS.some((tab) => tab.path === path)) {
    return <Navigate to="/app/finance/vue-ensemble" replace />
  }

  if (path === 'salaires' && !payrollAllowed) {
    return <Navigate to="/app/finance/vue-ensemble" replace />
  }

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-neutral-500">
            <Wallet className="size-4" />
            <span className="text-[12px] font-medium uppercase tracking-wide">{t('nav.finance')}</span>
          </div>
          <h1 className="mt-1 text-[24px] font-semibold tracking-tight text-neutral-900 dark:text-neutral-50">
            {t(tabs.find((x) => x.path === path)?.key ?? 'finance.overview.title')}
          </h1>
          <p className="mt-1 max-w-2xl text-[14px] text-neutral-500">{t('finance.subtitle')}</p>
        </div>
        {isOwner && path === 'salaires' ? (
          <label className="flex items-center gap-2 text-[13px] text-neutral-600 dark:text-neutral-300">
            <input
              type="checkbox"
              checked={adminsPayroll}
              onChange={async (e) => {
                if (!token) return
                const next = e.target.checked
                setAdminsPayroll(next)
                await patchFinanceSettings(token, { payrollVisibleToAdmins: next })
              }}
            />
            {t('finance.payroll.adminsToggle')}
          </label>
        ) : null}
      </header>

      <nav className="flex flex-wrap gap-1 border-b border-neutral-200 dark:border-neutral-800">
        {tabs.map((tab) => (
          <Link
            key={tab.path}
            to={`/app/finance/${tab.path}`}
            className={cn(
              'rounded-t-[8px] px-3 py-2 text-[13px] font-medium',
              path === tab.path
                ? 'bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-50'
                : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200',
            )}
          >
            {t(tab.key)}
          </Link>
        ))}
      </nav>

      {error ? (
        <div className="rounded-[8px] border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700">
          {error}
        </div>
      ) : null}

      {path === 'vue-ensemble' ? (
        <OverviewPanel overview={overview} loading={loading} t={t} />
      ) : null}
      {path === 'encaissements' && token ? (
        <RemittancesPanel token={token} canManage={canManage} t={t} />
      ) : null}
      {path === 'depenses' && token ? (
        <ExpensesPanel token={token} canManage={canManage} t={t} />
      ) : null}
      {path === 'salaires' && token ? (
        <PayrollPanel token={token} canManage={canManage} t={t} />
      ) : null}
      {path === 'achats' && token ? (
        <PurchasesPanel token={token} canManage={canManage} t={t} />
      ) : null}
      {path === 'rapports' && token ? <ReportsPanel token={token} t={t} /> : null}
    </div>
  )
}

type TFn = (k: MessageKey) => string

function OverviewPanel({
  overview,
  loading,
  t,
}: {
  overview: FinanceOverview | null
  loading: boolean
  t: TFn
}) {
  if (loading || !overview) {
    return <div className="text-[14px] text-neutral-500">{t('common.loading')}</div>
  }
  const k = overview.kpis
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label={t('finance.kpi.revenue')} value={millimesToLabel(k.revenueDelivered.amountMillimes)} />
        <Kpi label={t('finance.kpi.collected')} value={millimesToLabel(k.collected.amountMillimes)} />
        <Kpi label={t('finance.kpi.toCollect')} value={millimesToLabel(k.toCollect.amountMillimes)} />
        <Kpi label={t('finance.kpi.cogs')} value={millimesToLabel(k.cogs.amountMillimes)} />
        <Kpi label={t('finance.kpi.shipping')} value={millimesToLabel(k.shippingCosts.amountMillimes)} />
        <Kpi label={t('finance.kpi.expenses')} value={millimesToLabel(k.expenses.amountMillimes)} />
        <Kpi label={t('finance.kpi.payroll')} value={millimesToLabel(k.payroll.amountMillimes)} />
        <Kpi
          label={t('finance.kpi.net')}
          value={millimesToLabel(k.net.amountMillimes)}
          hint={k.marginPct != null ? `${t('finance.kpi.margin')} ${k.marginPct} %` : undefined}
        />
      </div>
      <section>
        <h2 className="mb-2 text-[14px] font-semibold">{t('finance.overview.monthly')}</h2>
        <div className="overflow-x-auto rounded-[10px] border border-neutral-200 dark:border-neutral-800">
          <table className="min-w-full text-left text-[13px]">
            <thead className="bg-neutral-50 text-neutral-500 dark:bg-neutral-900">
              <tr>
                <th className="px-3 py-2 font-medium">{t('finance.col.month')}</th>
                <th className="px-3 py-2 font-medium">{t('finance.kpi.revenue')}</th>
                <th className="px-3 py-2 font-medium">{t('finance.col.costs')}</th>
                <th className="px-3 py-2 font-medium">{t('finance.kpi.net')}</th>
              </tr>
            </thead>
            <tbody>
              {overview.monthly.map((row) => (
                <tr key={row.month} className="border-t border-neutral-100 dark:border-neutral-800">
                  <td className="px-3 py-2">{row.month}</td>
                  <td className="px-3 py-2">{millimesToLabel(row.revenue.amountMillimes)}</td>
                  <td className="px-3 py-2">{millimesToLabel(row.costs.amountMillimes)}</td>
                  <td className="px-3 py-2">{millimesToLabel(row.net.amountMillimes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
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

  const reload = useCallback(async () => {
    const [list, recon] = await Promise.all([
      fetchFinanceRemittances(token),
      fetchFinanceReconciliation(token),
    ])
    setRows(list as Array<Record<string, unknown>>)
    setSummary(recon as Record<string, unknown>)
  }, [token])

  useEffect(() => {
    void reload()
  }, [reload])

  const aging = (summary?.aging ?? {}) as Record<string, number>

  return (
    <div className="flex flex-col gap-6">
      {canManage ? (
        <form
          className="flex flex-wrap items-end gap-2 rounded-[10px] border border-neutral-200 p-3 dark:border-neutral-800"
          onSubmit={async (e) => {
            e.preventDefault()
            await createFinanceRemittance(token, {
              date,
              amountTnd: Number(amount),
              reference,
              autoMatch: true,
            })
            setAmount('')
            setReference('')
            await reload()
          }}
        >
          <label className="text-[12px]">
            {t('finance.col.date')}
            <input
              type="date"
              className="mt-1 block rounded border px-2 py-1"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label className="text-[12px]">
            {t('finance.col.amount')}
            <input
              type="number"
              step="0.001"
              className="mt-1 block rounded border px-2 py-1"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </label>
          <label className="text-[12px]">
            {t('finance.col.reference')}
            <input
              className="mt-1 block rounded border px-2 py-1"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </label>
          <button type="submit" className="rounded bg-neutral-900 px-3 py-2 text-[13px] text-white">
            {t('finance.remittances.add')}
          </button>
        </form>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-4">
        {(['0-7', '8-15', '16-30', '30+'] as const).map((bucket) => (
          <Kpi
            key={bucket}
            label={`${t('finance.remittances.aging')} ${bucket}`}
            value={String(aging[bucket] ?? 0)}
          />
        ))}
      </div>

      <div className="overflow-x-auto rounded-[10px] border border-neutral-200 dark:border-neutral-800">
        <table className="min-w-full text-left text-[13px]">
          <thead className="bg-neutral-50 text-neutral-500 dark:bg-neutral-900">
            <tr>
              <th className="px-3 py-2">{t('finance.col.date')}</th>
              <th className="px-3 py-2">{t('finance.col.amount')}</th>
              <th className="px-3 py-2">{t('finance.col.reference')}</th>
              <th className="px-3 py-2">{t('finance.col.status')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={String(r.id)} className="border-t border-neutral-100 dark:border-neutral-800">
                <td className="px-3 py-2">{String(r.date).slice(0, 10)}</td>
                <td className="px-3 py-2">{millimesToLabel(Number(r.amountMillimes) || 0)}</td>
                <td className="px-3 py-2">{String(r.reference ?? '—')}</td>
                <td className="px-3 py-2">{String(r.matchStatus)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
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
  const [amount, setAmount] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [note, setNote] = useState('')

  const reload = useCallback(async () => {
    const [list, cats] = await Promise.all([
      fetchFinanceExpenses(token),
      fetchFinanceCategories(token),
    ])
    setRows(list as Array<Record<string, unknown>>)
    setCategories(cats as Array<{ id: string; nameFr: string }>)
    if (!categoryId && Array.isArray(cats) && cats[0]) setCategoryId(cats[0].id)
  }, [token, categoryId])

  useEffect(() => {
    void reload()
  }, [reload])

  return (
    <div className="flex flex-col gap-4">
      {canManage ? (
        <form
          className="flex flex-wrap items-end gap-2 rounded-[10px] border border-neutral-200 p-3 dark:border-neutral-800"
          onSubmit={async (e) => {
            e.preventDefault()
            await createFinanceExpense(token, {
              date,
              categoryId,
              amountTnd: Number(amount),
              note,
            })
            setAmount('')
            setNote('')
            await reload()
          }}
        >
          <label className="text-[12px]">
            {t('finance.col.date')}
            <input type="date" className="mt-1 block rounded border px-2 py-1" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="text-[12px]">
            {t('finance.col.category')}
            <select className="mt-1 block rounded border px-2 py-1" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.nameFr}</option>
              ))}
            </select>
          </label>
          <label className="text-[12px]">
            {t('finance.col.amount')}
            <input type="number" step="0.001" className="mt-1 block rounded border px-2 py-1" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </label>
          <label className="text-[12px]">
            {t('finance.col.note')}
            <input className="mt-1 block rounded border px-2 py-1" value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <button type="submit" className="rounded bg-neutral-900 px-3 py-2 text-[13px] text-white">
            {t('finance.expenses.add')}
          </button>
        </form>
      ) : null}
      <div className="overflow-x-auto rounded-[10px] border border-neutral-200 dark:border-neutral-800">
        <table className="min-w-full text-left text-[13px]">
          <thead className="bg-neutral-50 text-neutral-500 dark:bg-neutral-900">
            <tr>
              <th className="px-3 py-2">{t('finance.col.date')}</th>
              <th className="px-3 py-2">{t('finance.col.category')}</th>
              <th className="px-3 py-2">{t('finance.col.amount')}</th>
              <th className="px-3 py-2">{t('finance.col.note')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={String(r.id)} className="border-t border-neutral-100 dark:border-neutral-800">
                <td className="px-3 py-2">{String(r.date).slice(0, 10)}</td>
                <td className="px-3 py-2">{String((r.category as { nameFr?: string } | undefined)?.nameFr ?? '')}</td>
                <td className="px-3 py-2">{millimesToLabel(Number(r.amountMillimes) || 0)}</td>
                <td className="px-3 py-2">{String(r.note ?? '')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[12px] text-neutral-400">{t('finance.expenses.metaHook')}</p>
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

  return (
    <div className="flex flex-col gap-4">
      {canManage ? (
        <form
          className="flex flex-wrap items-end gap-2 rounded-[10px] border border-neutral-200 p-3 dark:border-neutral-800"
          onSubmit={async (e) => {
            e.preventDefault()
            await upsertFinanceEmployee(token, {
              fullName: name,
              monthlySalaryMillimes: Math.round(Number(salary) * 1000),
              startDate: period,
            })
            setName('')
            setSalary('')
            await reload()
          }}
        >
          <label className="text-[12px]">
            {t('finance.payroll.name')}
            <input className="mt-1 block rounded border px-2 py-1" value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <label className="text-[12px]">
            {t('finance.payroll.salary')}
            <input type="number" step="0.001" className="mt-1 block rounded border px-2 py-1" value={salary} onChange={(e) => setSalary(e.target.value)} required />
          </label>
          <button type="submit" className="rounded bg-neutral-900 px-3 py-2 text-[13px] text-white">
            {t('finance.payroll.addEmployee')}
          </button>
          <button
            type="button"
            className="rounded border px-3 py-2 text-[13px]"
            onClick={async () => setRun((await buildFinancePayroll(token, period)) as Record<string, unknown>)}
          >
            {t('finance.payroll.build')}
          </button>
          {run?.id ? (
            <button
              type="button"
              className="rounded border px-3 py-2 text-[13px]"
              onClick={async () => setRun((await markFinancePayrollPaid(token, String(run.id))) as Record<string, unknown>)}
            >
              {t('finance.payroll.markPaid')}
            </button>
          ) : null}
        </form>
      ) : null}
      <ul className="space-y-1 text-[13px]">
        {employees.map((e) => (
          <li key={String(e.id)} className="rounded border border-neutral-200 px-3 py-2 dark:border-neutral-800">
            {String(e.fullName)} — {millimesToLabel(Number(e.monthlySalaryMillimes) || 0)}
          </li>
        ))}
      </ul>
      {run ? (
        <pre className="overflow-x-auto rounded-[10px] bg-neutral-50 p-3 text-[12px] dark:bg-neutral-900">
          {JSON.stringify(run.lines ?? run, null, 2)}
        </pre>
      ) : null}
    </div>
  )
}

function PurchasesPanel({
  token,
  canManage,
  t,
}: {
  token: string
  canManage: boolean
  t: TFn
}) {
  const [suppliers, setSuppliers] = useState<Array<Record<string, unknown>>>([])
  const [name, setName] = useState('')

  const reload = useCallback(async () => {
    setSuppliers((await fetchFinanceSuppliers(token)) as Array<Record<string, unknown>>)
  }, [token])

  useEffect(() => {
    void reload()
  }, [reload])

  return (
    <div className="flex flex-col gap-4">
      {canManage ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={async (e) => {
            e.preventDefault()
            await createFinanceSupplier(token, { name })
            setName('')
            await reload()
          }}
        >
          <input
            className="rounded border px-2 py-1 text-[13px]"
            placeholder={t('finance.purchases.supplier')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <button type="submit" className="rounded bg-neutral-900 px-3 py-2 text-[13px] text-white">
            {t('finance.purchases.addSupplier')}
          </button>
        </form>
      ) : null}
      <div className="overflow-x-auto rounded-[10px] border border-neutral-200 dark:border-neutral-800">
        <table className="min-w-full text-left text-[13px]">
          <thead className="bg-neutral-50 text-neutral-500 dark:bg-neutral-900">
            <tr>
              <th className="px-3 py-2">{t('finance.purchases.supplier')}</th>
              <th className="px-3 py-2">{t('finance.purchases.paid')}</th>
              <th className="px-3 py-2">{t('finance.purchases.owed')}</th>
            </tr>
          </thead>
          <tbody>
            {suppliers.map((s) => (
              <tr key={String(s.id)} className="border-t border-neutral-100 dark:border-neutral-800">
                <td className="px-3 py-2">{String(s.name)}</td>
                <td className="px-3 py-2">{millimesToLabel(Number((s.paid as { amountMillimes?: number })?.amountMillimes) || 0)}</td>
                <td className="px-3 py-2">{millimesToLabel(Number((s.owed as { amountMillimes?: number })?.amountMillimes) || 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function ReportsPanel({ token, t }: { token: string; t: TFn }) {
  const [data, setData] = useState<Record<string, unknown> | null>(null)
  useEffect(() => {
    void fetchFinanceReports(token).then((d) => setData(d as Record<string, unknown>))
  }, [token])
  if (!data) return <div className="text-[14px] text-neutral-500">{t('common.loading')}</div>
  const cash = data.cashFlow as {
    in: { amountMillimes: number }
    outExpenses: { amountMillimes: number }
    outPurchases: { amountMillimes: number }
    outSalaries: { amountMillimes: number }
    net: { amountMillimes: number }
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <Kpi label={t('finance.reports.cashIn')} value={millimesToLabel(cash.in.amountMillimes)} />
      <Kpi label={t('finance.reports.cashOutExpenses')} value={millimesToLabel(cash.outExpenses.amountMillimes)} />
      <Kpi label={t('finance.reports.cashOutPurchases')} value={millimesToLabel(cash.outPurchases.amountMillimes)} />
      <Kpi label={t('finance.reports.cashOutSalaries')} value={millimesToLabel(cash.outSalaries.amountMillimes)} />
      <Kpi label={t('finance.reports.cashNet')} value={millimesToLabel(cash.net.amountMillimes)} />
    </div>
  )
}
