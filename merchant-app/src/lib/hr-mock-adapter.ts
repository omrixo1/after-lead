// i18n-ignore-file — in-memory demo seed fixtures, not UI chrome.
import type { HrAdapter } from '@/lib/hr-adapter'
import type {
  HrStaffRow,
  HrTaskEarningRow,
  HrTaskEarningStatus,
  HrTaskEventType,
  HrTaskRow,
  HrTaskRuleRow,
  HrUserPerformanceResponse,
  TeamPerformanceResponse,
  UpsertHrStaffInput,
  UpsertHrTaskInput,
  UpsertHrTaskRuleInput,
} from '@/lib/hr-types'

const delay = (ms = 120) => new Promise((r) => setTimeout(r, ms))

function id(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`
}

function monthRange(from?: string, to?: string): { from: string; to: string } {
  if (from && to) return { from, to }
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0)
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999)
  return { from: start.toISOString(), to: end.toISOString() }
}

function seedStaff(): HrStaffRow[] {
  const now = new Date().toISOString()
  return [
    {
      id: 'staff_sara',
      userId: 'user_sara',
      fullName: 'Sara Ben Ali',
      email: 'sara@vea.test',
      phone: '+21620111111',
      jobTitle: 'Agent confirmation',
      kind: 'employee',
      salaryTnd: 1200,
      salaryPaymentType: 'monthly',
      roleLabel: 'Agent',
      active: true,
      createdAt: now,
    },
    {
      id: 'staff_karim',
      userId: 'user_karim',
      fullName: 'Karim Trabelsi',
      email: 'karim@vea.test',
      phone: '+21620222222',
      jobTitle: 'Agent confirmation',
      kind: 'employee',
      salaryTnd: 0.35,
      salaryPaymentType: 'per_task',
      roleLabel: 'Agent',
      active: true,
      createdAt: now,
    },
    {
      id: 'staff_amine',
      userId: 'user_amine',
      fullName: 'Amine Gharbi',
      email: 'amine@vea.test',
      phone: '+21620333333',
      jobTitle: 'Livreur',
      kind: 'driver',
      salaryTnd: 3.5,
      salaryPaymentType: 'per_task',
      roleLabel: 'Livreur',
      active: true,
      createdAt: now,
    },
    {
      id: 'staff_ines',
      userId: 'user_ines',
      fullName: 'Inès Mansouri',
      email: 'ines@vea.test',
      phone: null,
      jobTitle: 'Préparateur',
      kind: 'employee',
      salaryTnd: 950,
      salaryPaymentType: 'monthly',
      roleLabel: 'Préparateur',
      active: false,
      createdAt: now,
    },
  ]
}

function seedTasks(): HrTaskRow[] {
  return [
    { id: 'task_confirm', name: 'Confirmation commande', priceTnd: 0.35 },
    { id: 'task_pack', name: 'Préparation colis', priceTnd: 0.25 },
    { id: 'task_deliver', name: 'Livraison réussie', priceTnd: 3.5 },
  ]
}

function seedRules(staff: HrStaffRow[], tasks: HrTaskRow[]): HrTaskRuleRow[] {
  const now = new Date().toISOString()
  const confirm = tasks.find((t) => t.id === 'task_confirm')!
  const deliver = tasks.find((t) => t.id === 'task_deliver')!
  const pack = tasks.find((t) => t.id === 'task_pack')!
  const karim = staff.find((s) => s.id === 'staff_karim')!
  const amine = staff.find((s) => s.id === 'staff_amine')!
  const ines = staff.find((s) => s.id === 'staff_ines')!
  return [
    {
      id: 'rule_karim_confirm',
      staffId: karim.id,
      hrTaskId: confirm.id,
      eventType: 'ORDER_CONFIRMED',
      priceTnd: confirm.priceTnd,
      isActive: true,
      createdAt: now,
      updatedAt: now,
      taskName: confirm.name,
      staffName: karim.fullName,
    },
    {
      id: 'rule_amine_deliver',
      staffId: amine.id,
      hrTaskId: deliver.id,
      eventType: 'ORDER_DELIVERED',
      priceTnd: deliver.priceTnd,
      isActive: true,
      createdAt: now,
      updatedAt: now,
      taskName: deliver.name,
      staffName: amine.fullName,
    },
    {
      id: 'rule_ines_pack',
      staffId: ines.id,
      hrTaskId: pack.id,
      eventType: 'ORDER_PACKED',
      priceTnd: pack.priceTnd,
      isActive: false,
      createdAt: now,
      updatedAt: now,
      taskName: pack.name,
      staffName: ines.fullName,
    },
  ]
}

function seedEarnings(staff: HrStaffRow[], rules: HrTaskRuleRow[]): HrTaskEarningRow[] {
  const karim = staff.find((s) => s.id === 'staff_karim')!
  const amine = staff.find((s) => s.id === 'staff_amine')!
  const ruleK = rules.find((r) => r.id === 'rule_karim_confirm')!
  const ruleA = rules.find((r) => r.id === 'rule_amine_deliver')!
  const day = (d: number) => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), Math.min(d, 28), 10, 0, 0).toISOString()
  }
  const rows: HrTaskEarningRow[] = []
  for (let i = 1; i <= 18; i++) {
    rows.push({
      id: id('earn'),
      userId: karim.userId,
      staffId: karim.id,
      hrTaskId: ruleK.hrTaskId,
      hrTaskRuleId: ruleK.id,
      orderId: `ord_k_${i}`,
      orderLabel: `#10${100 + i}`,
      eventType: 'ORDER_CONFIRMED',
      amountTnd: ruleK.priceTnd,
      status: i <= 12 ? 'PENDING' : 'PAID',
      earnedAt: day(i),
      paidAt: i <= 12 ? null : day(i + 1),
    })
  }
  for (let i = 1; i <= 9; i++) {
    rows.push({
      id: id('earn'),
      userId: amine.userId,
      staffId: amine.id,
      hrTaskId: ruleA.hrTaskId,
      hrTaskRuleId: ruleA.id,
      orderId: `ord_a_${i}`,
      orderLabel: `#20${200 + i}`,
      eventType: 'ORDER_DELIVERED',
      amountTnd: ruleA.priceTnd,
      status: i <= 5 ? 'PENDING' : 'PAID',
      earnedAt: day(i + 2),
      paidAt: i <= 5 ? null : day(i + 3),
    })
  }
  return rows
}

/** In-memory HR store — never touches the network or database. */
export function createHrMockAdapter(): HrAdapter {
  const staff = seedStaff()
  const tasks = seedTasks()
  const rules = seedRules(staff, tasks)
  const earnings = seedEarnings(staff, rules)

  const inPeriod = (iso: string, from: string, to: string) => {
    const t = new Date(iso).getTime()
    return t >= new Date(from).getTime() && t <= new Date(to).getTime()
  }

  return {
    mode: 'mock',

    async listStaff() {
      await delay()
      return staff.map((s) => ({ ...s }))
    },

    async upsertStaff(existingId, input: UpsertHrStaffInput) {
      await delay()
      if (existingId) {
        const i = staff.findIndex((s) => s.id === existingId)
        if (i < 0) throw new Error('Staff not found')
        const prev = staff[i]!
        const next: HrStaffRow = {
          ...prev,
          fullName: input.fullName.trim(),
          email: input.email.trim(),
          phone: input.phone?.trim() || null,
          jobTitle: input.jobTitle.trim(),
          kind: input.kind,
          salaryTnd: input.salaryTnd,
          salaryPaymentType: input.salaryPaymentType,
          roleLabel: input.roleLabel?.trim() || prev.roleLabel,
          active: input.active ?? prev.active,
        }
        staff[i] = next
        return { ...next }
      }
      const row: HrStaffRow = {
        id: id('staff'),
        userId: id('user'),
        fullName: input.fullName.trim(),
        email: input.email.trim(),
        phone: input.phone?.trim() || null,
        jobTitle: input.jobTitle.trim(),
        kind: input.kind,
        salaryTnd: input.salaryTnd,
        salaryPaymentType: input.salaryPaymentType,
        roleLabel: input.roleLabel?.trim() || 'Agent',
        active: input.active ?? true,
        createdAt: new Date().toISOString(),
      }
      staff.push(row)
      return { ...row }
    },

    async setStaffActive(staffId, active) {
      await delay()
      const row = staff.find((s) => s.id === staffId)
      if (!row) throw new Error('Staff not found')
      row.active = active
      return { ...row }
    },

    async listTasks() {
      await delay()
      return tasks.map((t) => ({ ...t }))
    },

    async upsertTask(existingId, input: UpsertHrTaskInput) {
      await delay()
      if (existingId) {
        const i = tasks.findIndex((t) => t.id === existingId)
        if (i < 0) throw new Error('Task not found')
        const next = { ...tasks[i]!, name: input.name.trim(), priceTnd: input.priceTnd }
        tasks[i] = next
        return { ...next }
      }
      const row: HrTaskRow = { id: id('task'), name: input.name.trim(), priceTnd: input.priceTnd }
      tasks.push(row)
      return { ...row }
    },

    async deleteTask(taskId) {
      await delay()
      const i = tasks.findIndex((t) => t.id === taskId)
      if (i < 0) throw new Error('Task not found')
      if (rules.some((r) => r.hrTaskId === taskId && r.isActive)) {
        throw new Error('Task has active rules')
      }
      tasks.splice(i, 1)
    },

    async listTaskRules() {
      await delay()
      return rules.map((r) => ({ ...r }))
    },

    async upsertTaskRule(existingId, input: UpsertHrTaskRuleInput) {
      await delay()
      const st = staff.find((s) => s.id === input.staffId)
      const task = tasks.find((t) => t.id === input.hrTaskId)
      if (!st || !task) throw new Error('Staff or task not found')
      const now = new Date().toISOString()
      if (existingId) {
        const i = rules.findIndex((r) => r.id === existingId)
        if (i < 0) throw new Error('Rule not found')
        const next: HrTaskRuleRow = {
          ...rules[i]!,
          staffId: input.staffId,
          hrTaskId: input.hrTaskId,
          eventType: input.eventType,
          priceTnd: input.priceTnd,
          isActive: input.isActive ?? rules[i]!.isActive,
          updatedAt: now,
          taskName: task.name,
          staffName: st.fullName,
        }
        rules[i] = next
        return { ...next }
      }
      const row: HrTaskRuleRow = {
        id: id('rule'),
        staffId: input.staffId,
        hrTaskId: input.hrTaskId,
        eventType: input.eventType,
        priceTnd: input.priceTnd,
        isActive: input.isActive ?? true,
        createdAt: now,
        updatedAt: now,
        taskName: task.name,
        staffName: st.fullName,
      }
      rules.push(row)
      return { ...row }
    },

    async setTaskRuleActive(ruleId, isActive) {
      await delay()
      const row = rules.find((r) => r.id === ruleId)
      if (!row) throw new Error('Rule not found')
      row.isActive = isActive
      row.updatedAt = new Date().toISOString()
      return { ...row }
    },

    async getTeamPerformance(params) {
      await delay()
      const period = monthRange(params?.from, params?.to)
      const members = staff
        .filter((s) => s.active)
        .map((s) => {
          const mine = earnings.filter(
            (e) => e.userId === s.userId && inPeriod(e.earnedAt, period.from, period.to),
          )
          const ok = mine.filter((e) => e.status !== 'VOID')
          const cancelled = mine.filter((e) => e.eventType === 'ORDER_CANCELLED').length
          const earningsTnd = ok.reduce((sum, e) => sum + e.amountTnd, 0)
          const pendingTnd = ok
            .filter((e) => e.status === 'PENDING')
            .reduce((sum, e) => sum + e.amountTnd, 0)
          const successRatePercent =
            ok.length === 0 ? 100 : Math.round(((ok.length - cancelled) / ok.length) * 1000) / 10
          return {
            userId: s.userId,
            staffId: s.id,
            fullName: s.fullName,
            email: s.email,
            roleLabel: s.roleLabel,
            tasksCount: ok.length,
            successRatePercent,
            earningsTnd: Math.round(earningsTnd * 1000) / 1000,
            pendingTnd: Math.round(pendingTnd * 1000) / 1000,
          }
        })
        .filter((m) => m.tasksCount > 0 || m.pendingTnd > 0 || true)
      return {
        period,
        members,
        totalEarningsTnd: Math.round(members.reduce((s, m) => s + m.earningsTnd, 0) * 1000) / 1000,
        pendingTnd: Math.round(members.reduce((s, m) => s + m.pendingTnd, 0) * 1000) / 1000,
      } satisfies TeamPerformanceResponse
    },

    async getUserPerformance(userId, params) {
      await delay()
      const period = monthRange(params?.from, params?.to)
      const mine = earnings.filter(
        (e) => e.userId === userId && inPeriod(e.earnedAt, period.from, period.to),
      )
      const byEventMap = new Map<HrTaskEventType, { count: number; totalTnd: number }>()
      for (const e of mine) {
        if (e.status === 'VOID') continue
        const cur = byEventMap.get(e.eventType) ?? { count: 0, totalTnd: 0 }
        cur.count += 1
        cur.totalTnd += e.amountTnd
        byEventMap.set(e.eventType, cur)
      }
      const byEvent = [...byEventMap.entries()].map(([eventType, v]) => ({
        eventType,
        count: v.count,
        totalTnd: Math.round(v.totalTnd * 1000) / 1000,
      }))
      const pendingTnd = mine
        .filter((e) => e.status === 'PENDING')
        .reduce((s, e) => s + e.amountTnd, 0)
      const paidTnd = mine.filter((e) => e.status === 'PAID').reduce((s, e) => s + e.amountTnd, 0)
      const timeline = [...mine]
        .sort((a, b) => b.earnedAt.localeCompare(a.earnedAt))
        .slice(0, 40)
        .map((e) => ({
          id: e.id,
          earnedAt: e.earnedAt,
          eventType: e.eventType,
          amountTnd: e.amountTnd,
          status: e.status as HrTaskEarningStatus,
          orderLabel: e.orderLabel,
        }))
      return {
        period,
        byEvent,
        pendingTnd: Math.round(pendingTnd * 1000) / 1000,
        paidTnd: Math.round(paidTnd * 1000) / 1000,
        timeline,
      } satisfies HrUserPerformanceResponse
    },

    async markEarningsPaid(userIds, _month) {
      await delay()
      let updated = 0
      const now = new Date().toISOString()
      for (const e of earnings) {
        if (e.status !== 'PENDING') continue
        if (!userIds.includes(e.userId)) continue
        e.status = 'PAID'
        e.paidAt = now
        updated += 1
      }
      return { updated }
    },
  }
}
