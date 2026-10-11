import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { AfterLeadLoadingMark, PageLogoLoader } from '@/components/shared/after-lead-loading'
import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ApiError } from '@/lib/api'
import { createHrTaskRule, listHrTaskRules, updateHrTaskRule, type HrTaskEventType } from '@/lib/hr-earnings-api'
import { hrTaskEventLabel } from '@/lib/hr-earnings-display'
import { createHrTask, listHrTasks } from '@/lib/hr-tasks-api'
import { listHrTenants } from '@/lib/hr-portal-api'
import { listRoles, updateRole, type RoleOption } from '@/lib/roles-api'

const PAY_TYPES = [
  { value: 'PER_TASK', label: 'Par tâche' },
  { value: 'MONTHLY', label: 'Mensuel' },
  { value: 'WEEKLY', label: 'Hebdomadaire' },
] as const

function roleKind(role: RoleOption): 'confirm' | 'driver' | 'other' {
  const s = `${role.slug} ${role.name}`.toLowerCase()
  if (/livreur|driver|coursier|chauffeur/.test(s)) return 'driver'
  if (/confirm|confirmation|cod/.test(s)) return 'confirm'
  return 'other'
}

function eventsForKind(k: 'confirm' | 'driver' | 'other'): HrTaskEventType[] {
  if (k === 'driver') return ['ORDER_DELIVERED', 'DELIVERY_ATTEMPT_FAILED', 'ORDER_PACKED', 'RETURN_HANDLED']
  if (k === 'confirm') return ['ORDER_CONFIRMED', 'ORDER_CANCELLED']
  return []
}

function parsePrice(raw: string): number | undefined {
  const t = raw.replace(/\s/g, '').replace(',', '.')
  if (t === '') return undefined
  const n = Number.parseFloat(t)
  if (!Number.isFinite(n) || n < 0) return undefined
  return Math.round(n * 1000) / 1000
}

type Props = { token: string }

export function HrRemunerationSettingsBlock({ token }: Props) {
  const { user } = useAuth()
  const qc = useQueryClient()
  const [err, setErr] = useState<string | null>(null)

  const tenantsPickQ = useQuery({
    queryKey: ['settings', 'hr-remuneration', 'tenants'],
    queryFn: () => listHrTenants(token),
    enabled: Boolean(token && user?.isSuperAdmin && !user?.tenantId),
  })
  const [tenantOverride, setTenantOverride] = useState<string | undefined>(undefined)

  useEffect(() => {
    if (user?.tenantId) {
      setTenantOverride(undefined)
      return
    }
    const rows = tenantsPickQ.data
    if (rows?.length && !tenantOverride) {
      setTenantOverride(rows[0].id)
    }
  }, [user?.tenantId, tenantsPickQ.data, tenantOverride])

  const apiTenantId = user?.tenantId ?? tenantOverride

  const rolesQ = useQuery({
    queryKey: ['settings', 'hr-remuneration', 'roles', apiTenantId ?? ''],
    queryFn: () => listRoles(token, { tenantId: apiTenantId }),
    enabled: Boolean(token && apiTenantId),
  })
  const tasksQ = useQuery({
    queryKey: ['settings', 'hr-remuneration', 'tasks', apiTenantId ?? ''],
    queryFn: () => listHrTasks(token, { tenantId: apiTenantId }),
    enabled: Boolean(token && apiTenantId),
  })
  const rulesQ = useQuery({
    queryKey: ['settings', 'hr-remuneration', 'rules', apiTenantId ?? ''],
    queryFn: () => listHrTaskRules(token, { tenantId: apiTenantId }),
    enabled: Boolean(token && apiTenantId),
  })

  const roles = useMemo(() => [...(rolesQ.data ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'fr')), [rolesQ.data])
  const tasks = tasksQ.data ?? []
  const rules = rulesQ.data ?? []

  const invalidate = () =>
    void qc
      .invalidateQueries({ queryKey: ['settings', 'hr-remuneration'] })
      .then(() => {
        void rulesQ.refetch()
        void rolesQ.refetch()
        void qc.invalidateQueries({ queryKey: ['hr', 'task-rules'] })
      })

  const patchRolePay = useMutation({
    mutationFn: async ({ id, hrDefaultPaymentType }: { id: string; hrDefaultPaymentType: string }) => {
      await updateRole(token, id, { hrDefaultPaymentType })
    },
    onSuccess: invalidate,
    onError: (e) =>
      setErr(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Enregistrement impossible.'),
  })

  const saveRule = useMutation({
    mutationFn: async (input: {
      roleId: string
      eventType: HrTaskEventType
      priceTnd: number
      isActive: boolean
      existingId?: string
    }) => {
      if (!apiTenantId) throw new Error('Organisation (tenant) non sélectionnée.')
      if (input.existingId) {
        await updateHrTaskRule(token, input.existingId, { priceTnd: input.priceTnd, isActive: input.isActive })
        return
      }
      const label = hrTaskEventLabel(input.eventType)
      let task = tasks.find((t) => t.name.trim() === label)
      if (!task) {
        task = await createHrTask(token, { name: label, priceTnd: input.priceTnd }, { tenantId: apiTenantId })
        await qc.invalidateQueries({ queryKey: ['settings', 'hr-remuneration', 'tasks'] })
      }
      await createHrTaskRule(
        token,
        {
          roleId: input.roleId,
          hrTaskId: task.id,
          eventType: input.eventType,
          priceTnd: input.priceTnd,
          isActive: input.isActive,
        },
        { tenantId: apiTenantId },
      )
    },
    onSuccess: invalidate,
    onError: (e) =>
      setErr(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Règle introuvable ou conflit.'),
  })

  const busy =
    rolesQ.isPending ||
    rulesQ.isPending ||
    tasksQ.isPending ||
    (Boolean(token && user?.isSuperAdmin && !user?.tenantId) && tenantsPickQ.isPending)

  return (
    <div className="space-y-6">
      {err ? (
        <p className="text-sm text-destructive" role="alert">
          {err}
        </p>
      ) : null}
      {!user?.tenantId && user?.isSuperAdmin ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA]/60 px-3 py-2 text-xs dark:border-border dark:bg-muted/20">
          <span className="font-medium text-foreground">Organisation ERP</span>
          {tenantsPickQ.isPending ? (
            <AfterLeadLoadingMark size="sm" />
          ) : (
            <Select
              value={tenantOverride ?? tenantsPickQ.data?.[0]?.id ?? ''}
              onValueChange={setTenantOverride}
            >
              <SelectTrigger className="h-8 max-w-xs rounded-md bg-background px-2 text-xs">
                <SelectValue placeholder="Organisation" />
              </SelectTrigger>
              <SelectContent>
                {(tenantsPickQ.data ?? []).map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      ) : null}
      {!apiTenantId && !busy ? (
        <p className="text-sm text-muted-foreground">Impossible de déterminer l&apos;organisation (tenant).</p>
      ) : null}
      {busy ? (
        <PageLogoLoader variant="inline" className="min-h-[min(28vh,220px)]" />
      ) : null}
      {roles.map((role) => {
        const kind = roleKind(role)
        const events = eventsForKind(kind)
        const pay = (role.hrDefaultPaymentType ?? 'PER_TASK').toUpperCase()
        const payNorm = PAY_TYPES.some((p) => p.value === pay) ? pay : 'PER_TASK'
        return (
          <section
            key={role.id}
            className="rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-sm dark:border-border dark:bg-card dark:shadow-none"
          >
            <h3 className="text-sm font-semibold text-[#1F2937] dark:text-foreground">Rémunération — {role.name}</h3>
            <p className="mt-1 text-xs text-[#6B7280] dark:text-muted-foreground">
              Type de paiement par défaut pour ce poste (les employés peuvent avoir une rémunération mensuelle dans la
              fiche employé).
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              {PAY_TYPES.map((opt) => (
                <label key={opt.value} className="flex cursor-pointer items-center gap-2 text-xs">
                  <input
                    type="radio"
                    name={`pay-${role.id}`}
                    checked={payNorm === opt.value}
                    disabled={patchRolePay.isPending}
                    onChange={() => {
                      setErr(null)
                      void patchRolePay.mutateAsync({ id: role.id, hrDefaultPaymentType: opt.value })
                    }}
                  />
                  {opt.label}
                </label>
              ))}
            </div>
            {payNorm === 'PER_TASK' && events.length > 0 ? (
              <div className="mt-4 space-y-3 border-t border-[#E5E7EB] pt-4 dark:border-border">
                <p className="text-xs font-medium text-[#1F2937] dark:text-foreground">Événements rémunérés</p>
                {events.map((et) => {
                  const rule = rules.find((r) => r.roleId === role.id && r.eventType === et)
                  return (
                    <EventRuleRow
                      key={`${role.id}-${et}`}
                      label={hrTaskEventLabel(et)}
                      priceInitial={rule ? String(rule.priceTnd) : ''}
                      activeInitial={rule?.isActive ?? false}
                      disabled={saveRule.isPending}
                      onSave={async (priceRaw, isActive) => {
                        setErr(null)
                        const priceTnd = parsePrice(priceRaw)
                        if (priceTnd === undefined) {
                          setErr('Prix TND invalide.')
                          return
                        }
                        await saveRule.mutateAsync({
                          roleId: role.id,
                          eventType: et,
                          priceTnd,
                          isActive,
                          existingId: rule?.id,
                        })
                      }}
                    />
                  )
                })}
              </div>
            ) : payNorm === 'PER_TASK' && events.length === 0 ? (
              <p className="mt-3 text-xs text-muted-foreground">
                Pour les postes hors confirmation / livraison, configurez les règles depuis la fiche employé ou
                étendez les libellés de poste (confirmateur, livreur…).
              </p>
            ) : null}
          </section>
        )
      })}
    </div>
  )
}

function EventRuleRow({
  label,
  priceInitial,
  activeInitial,
  disabled,
  onSave,
}: {
  label: string
  priceInitial: string
  activeInitial: boolean
  disabled: boolean
  onSave: (price: string, active: boolean) => Promise<void>
}) {
  const [price, setPrice] = useState(priceInitial)
  const [active, setActive] = useState(activeInitial)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setPrice(priceInitial)
    setActive(activeInitial)
  }, [priceInitial, activeInitial])

  return (
    <div className="flex flex-wrap items-end gap-3 rounded-lg border border-[#F3F4F6] bg-[#FAFAFA]/60 p-3 dark:border-border dark:bg-muted/20">
      <label className="min-w-[180px] flex-1 text-xs text-muted-foreground">
        {label}
        <Input
          className="mt-1 h-9 font-mono"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          inputMode="decimal"
          disabled={disabled || saving}
        />
      </label>
      <label className="flex items-center gap-2 text-xs">
        <input
          type="checkbox"
          checked={active}
          disabled={disabled || saving}
          onChange={(e) => setActive(e.target.checked)}
        />
        Actif
      </label>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="rounded-lg"
        disabled={disabled || saving}
        onClick={async () => {
          setSaving(true)
          try {
            await onSave(price, active)
          } finally {
            setSaving(false)
          }
        }}
      >
        {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
        Enregistrer
      </Button>
    </div>
  )
}
