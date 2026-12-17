// i18n-ignore-file — in-memory demo seed fixtures, not UI chrome.
import type { HrAdapter } from '@/lib/hr-adapter'
import {
  accessFromMember,
  applySeedAppAccess,
  assertEmailNotOtherCompany,
  emptyAppAccess,
  HR_MOCK_BOUTIQUES,
  pushActivity as pushEmployeeActivity,
  seedMockDirectory,
  type MockDirectoryMember,
} from '@/lib/hr-mock-access'
import { detailFromRun, recomputeRunTotals, seedMockPayroll } from '@/lib/hr-mock-payroll'
import { buildPayslipLine, sumVariablePrimesForMonth } from '@/lib/hr-payroll-calc'
import {
  HR_PAYROLL_PARAMS_2026,
  type HrPayrollParameterSet,
} from '@/lib/hr-payroll-params'
import type {
  CreateHrLeaveRequestInput,
  CreateHrPayrollParameterSetInput,
  HrAdvance,
  HrAppAccessRole,
  HrEmployee,
  HrInviteAppAccessInput,
  HrLeaveBalance,
  HrLeaveRequest,
  HrLeaveType,
  HrPayrollActivityEntry,
  HrPayrollRun,
  HrPayslipLine,
  HrPublicHoliday,
  HrSettings,
  HrTaskEarning,
  HrTaskPayRule,
  HrUpdateAppAccessInput,
  MarkHrPayrollPaidInput,
  PatchHrPayrollParameterSetInput,
  PatchHrPayslipInput,
  PatchHrSettingsInput,
  ReopenHrPayrollInput,
  UpsertHrEmployeeInput,
  UpsertHrLeaveTypeInput,
  UpsertHrPublicHolidayInput,
  UpsertHrTaskPayRuleInput,
} from '@/lib/hr-types'
import { HrAccessError } from '@/lib/hr-types'
import { defaultPayRegime } from '@/lib/hr-payroll-calc'

const delay = (ms = 100) => new Promise((r) => setTimeout(r, ms))
const id = (p: string) => `${p}_${Math.random().toString(36).slice(2, 10)}`
const yearNow = () => new Date().getFullYear()

function maskCin(cin: string | null): string {
  if (!cin || cin.length < 4) return '••••• ----'
  return `••••• ${cin.slice(-4)}`
}

export function createHrMockAdapter(): HrAdapter {
  let settings: HrSettings = {
    leaveYearStartMonth: 1,
    defaultAnnualLeaveDays: 18,
    taskPayEnabled: false,
    payrollVisibleToAdmins: false,
    payrollViewerRoles: ['OWNER', 'TENANT_ADMIN'],
  }

  let parameterSets: HrPayrollParameterSet[] = [
    {
      ...HR_PAYROLL_PARAMS_2026,
      irppBrackets: HR_PAYROLL_PARAMS_2026.irppBrackets.map((b) => ({ ...b })),
      overtimeRules: HR_PAYROLL_PARAMS_2026.overtimeRules.map((r) => ({ ...r })),
      leaveAccrual: {
        ...HR_PAYROLL_PARAMS_2026.leaveAccrual,
        ageBands: HR_PAYROLL_PARAMS_2026.leaveAccrual.ageBands.map((b) => ({ ...b })),
      },
      workingDays: [...HR_PAYROLL_PARAMS_2026.workingDays],
      civpRules: { ...HR_PAYROLL_PARAMS_2026.civpRules },
      stageRules: { ...HR_PAYROLL_PARAMS_2026.stageRules },
    },
  ]

  function cloneParamSet(s: HrPayrollParameterSet): HrPayrollParameterSet {
    return {
      ...s,
      irppBrackets: s.irppBrackets.map((b) => ({ ...b })),
      overtimeRules: s.overtimeRules.map((r) => ({ ...r })),
      leaveAccrual: {
        ...s.leaveAccrual,
        ageBands: s.leaveAccrual.ageBands.map((b) => ({ ...b })),
      },
      workingDays: [...s.workingDays],
      civpRules: { ...s.civpRules },
      stageRules: { ...s.stageRules },
    }
  }

  function activeParamSet(): HrPayrollParameterSet {
    const sorted = [...parameterSets].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))
    return sorted[0] ?? HR_PAYROLL_PARAMS_2026
  }

  const leaveTypes: HrLeaveType[] = [
    {
      id: 'lt_annual',
      key: 'annual',
      nameFr: 'Congé annuel',
      nameEn: 'Annual leave',
      nameAr: 'إجازة سنوية',
      color: '#3B82F6',
      paid: true,
      deductsBalance: true,
      requiresApproval: true,
      requiresDocument: false,
      sortOrder: 1,
      active: true,
    },
    {
      id: 'lt_sick',
      key: 'sick',
      nameFr: 'Maladie',
      nameEn: 'Sick leave',
      nameAr: 'مرض',
      color: '#F59E0B',
      paid: true,
      deductsBalance: false,
      requiresApproval: true,
      requiresDocument: true,
      sortOrder: 2,
      active: true,
    },
    {
      id: 'lt_unpaid',
      key: 'unpaid',
      nameFr: 'Sans solde',
      nameEn: 'Unpaid leave',
      nameAr: 'بدون أجر',
      color: '#6B7280',
      paid: false,
      deductsBalance: false,
      requiresApproval: true,
      requiresDocument: false,
      sortOrder: 3,
      active: true,
    },
  ]

  let holidays: HrPublicHoliday[] = [
    {
      id: 'hol_2026_newyear',
      date: '2026-01-01',
      year: 2026,
      nameFr: 'Nouvel An',
      nameEn: 'New Year’s Day',
      nameAr: 'رأس السنة',
      kind: 'FIXED',
    },
    {
      id: 'hol_2026_revolution',
      date: '2026-01-14',
      year: 2026,
      nameFr: 'Fête de la Révolution',
      nameEn: 'Revolution Day',
      nameAr: 'عيد الثورة',
      kind: 'FIXED',
    },
    {
      id: 'hol_2026_independence',
      date: '2026-03-20',
      year: 2026,
      nameFr: 'Fête de l’Indépendance',
      nameEn: 'Independence Day',
      nameAr: 'عيد الاستقلال',
      kind: 'FIXED',
    },
    {
      id: 'hol_2026_martyrs',
      date: '2026-04-09',
      year: 2026,
      nameFr: 'Journée des Martyrs',
      nameEn: 'Martyrs’ Day',
      nameAr: 'عيد الشهداء',
      kind: 'FIXED',
    },
    {
      id: 'hol_2026_labour',
      date: '2026-05-01',
      year: 2026,
      nameFr: 'Fête du Travail',
      nameEn: 'Labour Day',
      nameAr: 'عيد الشغل',
      kind: 'FIXED',
    },
    {
      id: 'hol_2026_republic',
      date: '2026-07-25',
      year: 2026,
      nameFr: 'Fête de la République',
      nameEn: 'Republic Day',
      nameAr: 'عيد الجمهورية',
      kind: 'FIXED',
    },
    {
      id: 'hol_2026_women',
      date: '2026-08-13',
      year: 2026,
      nameFr: 'Fête de la Femme',
      nameEn: 'Women’s Day',
      nameAr: 'عيد المرأة',
      kind: 'FIXED',
    },
    {
      id: 'hol_2026_evacuation',
      date: '2026-10-15',
      year: 2026,
      nameFr: 'Fête de l’Évacuation',
      nameEn: 'Evacuation Day',
      nameAr: 'عيد الجلاء',
      kind: 'FIXED',
    },
    {
      id: 'hol_2026_eid_fitr',
      date: '2026-03-21',
      year: 2026,
      nameFr: 'Aïd el-Fitr (estim.)',
      nameEn: 'Eid al-Fitr (est.)',
      nameAr: 'عيد الفطر (تقديري)',
      kind: 'RELIGIOUS',
    },
    {
      id: 'hol_2026_eid_adha',
      date: '2026-05-27',
      year: 2026,
      nameFr: 'Aïd el-Adha (estim.)',
      nameEn: 'Eid al-Adha (est.)',
      nameAr: 'عيد الأضحى (تقديري)',
      kind: 'RELIGIOUS',
    },
  ]

  const directory: MockDirectoryMember[] = seedMockDirectory()
  const pendingInvites = new Map<
    string,
    {
      id: string
      employeeId: string
      email: string
      role: Exclude<HrAppAccessRole, 'OWNER'>
      allBrands: boolean
      boutiqueIds: string[]
      boutiqueLabels: string[]
      createdAt: string
    }
  >()

  const employeesRaw = [
    {
      id: 'emp_sara',
      userId: 'user_sara',
      firstName: 'Sara',
      lastName: 'Ben Ali',
      fullName: 'Sara Ben Ali',
      email: 'sara@vea.test',
      phone: '+21620111111',
      birthDate: '1996-04-12',
      cin: '08457841',
      address: '12 rue de la République, Tunis',
      photoUrl: null,
      jobTitle: 'Agent confirmation',
      roleLabel: 'Agent',
      teamLabel: 'Confirmation',
      warehouseLabel: 'Entrepôt Tunis',
      warehouseId: null,
      workTeamId: null,
      hireDate: '2024-03-01',
      seniorityDate: '2024-03-01',
      leftAt: null,
      leftReason: null,
      managerEmployeeId: null,
      contractType: 'CDI',
      payRegime: 'SALARIE',
      paymentMode: 'TRANSFER',
      fiscalId: null,
      feeWithholdingBps: null,
      startDate: '2024-03-01',
      endDate: null,
      trialEndDate: '2024-06-01',
      category: 'Non-cadre',
      workRegimeHours: 40,
      baseSalaryMillimes: 1_200_000,
      currency: 'TND',
      indemnities: [
        { id: 'ind_sara_tr', label: 'Transport', amountMillimes: 50_000, cnssSubject: false, taxable: false },
        { id: 'ind_sara_pr', label: 'Présence', amountMillimes: 30_000, cnssSubject: true, taxable: true },
      ],
      contractHistory: [
        {
          id: 'ch_sara_1',
          contractType: 'CDD',
          jobTitle: 'Agent confirmation',
          startDate: '2023-09-01',
          endDate: '2024-02-28',
        },
        {
          id: 'ch_sara_2',
          contractType: 'CDI',
          jobTitle: 'Agent confirmation',
          startDate: '2024-03-01',
          endDate: null,
        },
      ],
      isHeadOfHousehold: true,
      childrenCount: 2,
      emergencyName: 'Amira Ben Ali',
      emergencyPhone: '+21698111222',
      bankName: 'BIAT',
      iban: 'TN59 1000 0000 0000 0000 0000',
      status: 'ACTIVE',
      active: true,
      notes: null,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'emp_karim',
      userId: 'user_karim',
      firstName: 'Karim',
      lastName: 'Trabelsi',
      fullName: 'Karim Trabelsi',
      email: 'karim@vea.test',
      phone: '+21620222222',
      birthDate: '1992-11-03',
      cin: '09123456',
      address: '8 avenue Habib Bourguiba, Sousse',
      photoUrl: null,
      jobTitle: 'Agent confirmation',
      roleLabel: 'Agent',
      teamLabel: 'Confirmation',
      warehouseLabel: 'Entrepôt Tunis',
      warehouseId: null,
      workTeamId: null,
      hireDate: '2024-06-15',
      seniorityDate: '2024-06-15',
      leftAt: null,
      leftReason: null,
      managerEmployeeId: null,
      contractType: 'CDI',
      payRegime: 'SALARIE',
      paymentMode: 'TRANSFER',
      fiscalId: null,
      feeWithholdingBps: null,
      startDate: '2024-06-15',
      endDate: null,
      trialEndDate: '2024-09-15',
      category: 'Non-cadre',
      workRegimeHours: 40,
      baseSalaryMillimes: 1_100_000,
      currency: 'TND',
      indemnities: [{ id: 'ind_karim_tr', label: 'Transport', amountMillimes: 50_000, cnssSubject: false, taxable: false }],
      contractHistory: [
        {
          id: 'ch_karim_1',
          contractType: 'CDI',
          jobTitle: 'Agent confirmation',
          startDate: '2024-06-15',
          endDate: null,
        },
      ],
      isHeadOfHousehold: true,
      childrenCount: 2,
      emergencyName: 'Leila Trabelsi',
      emergencyPhone: '+21698333444',
      bankName: 'STB',
      iban: 'TN59 2000 0000 0000 0000 0001',
      status: 'ON_LEAVE',
      active: true,
      notes: 'Congé annuel jusqu’au 20 déc.',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'emp_amine',
      userId: 'user_amine',
      firstName: 'Amine',
      lastName: 'Gharbi',
      fullName: 'Amine Gharbi',
      email: 'amine@vea.test',
      phone: '+21620333333',
      birthDate: '1998-07-22',
      cin: '07881234',
      address: 'Cité Olympique, Ariana',
      photoUrl: null,
      jobTitle: 'Livreur',
      roleLabel: 'Livreur',
      teamLabel: 'Livraison',
      warehouseLabel: 'Entrepôt Tunis',
      warehouseId: null,
      workTeamId: null,
      hireDate: '2025-01-10',
      seniorityDate: '2025-01-10',
      leftAt: null,
      leftReason: null,
      managerEmployeeId: null,
      contractType: 'CDD',
      payRegime: 'SALARIE',
      paymentMode: 'CHEQUE',
      fiscalId: null,
      feeWithholdingBps: null,
      startDate: '2025-01-10',
      endDate: '2026-01-09',
      trialEndDate: '2025-04-10',
      category: 'Non-cadre',
      workRegimeHours: 48,
      baseSalaryMillimes: 900_000,
      currency: 'TND',
      indemnities: [{ id: 'ind_amine_tr', label: 'Transport', amountMillimes: 80_000, cnssSubject: false, taxable: false }],
      contractHistory: [
        {
          id: 'ch_amine_1',
          contractType: 'CDD',
          jobTitle: 'Livreur',
          startDate: '2025-01-10',
          endDate: '2026-01-09',
        },
      ],
      isHeadOfHousehold: false,
      childrenCount: 0,
      emergencyName: 'Sami Gharbi',
      emergencyPhone: '+21698555666',
      bankName: 'UIB',
      iban: null,
      status: 'ACTIVE',
      active: true,
      notes: null,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'emp_ines',
      userId: null,
      firstName: 'Inès',
      lastName: 'Mansouri',
      fullName: 'Inès Mansouri',
      email: 'ines@vea.test',
      phone: null,
      birthDate: '1995-01-18',
      cin: '06774567',
      address: 'La Marsa',
      photoUrl: null,
      jobTitle: 'Préparateur',
      roleLabel: 'Préparateur',
      teamLabel: 'Préparation',
      warehouseLabel: 'Entrepôt Tunis',
      warehouseId: null,
      workTeamId: null,
      hireDate: '2023-09-01',
      seniorityDate: '2023-09-01',
      leftAt: '2025-11-30',
      leftReason: 'Fin de contrat',
      managerEmployeeId: null,
      contractType: 'CDI',
      payRegime: 'SALARIE',
      paymentMode: 'TRANSFER',
      fiscalId: null,
      feeWithholdingBps: null,
      startDate: '2023-09-01',
      endDate: '2025-11-30',
      trialEndDate: null,
      category: 'Non-cadre',
      workRegimeHours: 40,
      baseSalaryMillimes: 950_000,
      currency: 'TND',
      indemnities: [],
      contractHistory: [
        {
          id: 'ch_ines_1',
          contractType: 'CDI',
          jobTitle: 'Préparateur',
          startDate: '2023-09-01',
          endDate: '2025-11-30',
        },
      ],
      isHeadOfHousehold: false,
      childrenCount: 1,
      emergencyName: null,
      emergencyPhone: null,
      bankName: null,
      iban: null,
      status: 'LEFT',
      active: false,
      notes: 'Départ volontaire.',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'emp_youssef',
      userId: null,
      firstName: 'Youssef',
      lastName: 'Mansouri',
      fullName: 'Youssef Mansouri',
      email: 'youssef@vea.test',
      phone: '+21655112233',
      birthDate: '1992-07-04',
      cin: '09126610',
      address: 'Ariana',
      photoUrl: null,
      jobTitle: 'Coursier (à la livraison)',
      roleLabel: 'Coursier',
      teamLabel: 'Livraison',
      warehouseLabel: 'Entrepôt Tunis',
      warehouseId: null,
      workTeamId: null,
      hireDate: '2025-06-01',
      seniorityDate: '2025-06-01',
      leftAt: null,
      leftReason: null,
      managerEmployeeId: 'emp_amine',
      contractType: 'FREELANCE',
      payRegime: 'PRESTATAIRE',
      paymentMode: 'CASH',
      fiscalId: 'PAT-784512',
      feeWithholdingBps: 0,
      startDate: '2025-06-01',
      endDate: null,
      trialEndDate: null,
      category: 'Prestataire',
      workRegimeHours: 40,
      baseSalaryMillimes: 0,
      currency: 'TND',
      indemnities: [],
      contractHistory: [
        {
          id: 'ch_youssef_1',
          contractType: 'FREELANCE',
          jobTitle: 'Coursier (à la livraison)',
          startDate: '2025-06-01',
          endDate: null,
        },
      ],
      isHeadOfHousehold: false,
      childrenCount: 0,
      emergencyName: null,
      emergencyPhone: null,
      bankName: null,
      iban: null,
      status: 'ACTIVE',
      active: true,
      notes: 'Honoraires par livraison, paiement espèces.',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'emp_nour',
      userId: null,
      firstName: 'Nour',
      lastName: 'Jebali',
      fullName: 'Nour Jebali',
      email: 'nour@vea.test',
      phone: '+21698770011',
      birthDate: '2001-11-22',
      cin: '12344402',
      address: 'Ben Arous',
      photoUrl: null,
      jobTitle: 'Assistante préparation',
      roleLabel: 'Préparateur',
      teamLabel: 'Préparation',
      warehouseLabel: 'Entrepôt Tunis',
      warehouseId: null,
      workTeamId: null,
      hireDate: '2026-09-01',
      seniorityDate: '2026-09-01',
      leftAt: null,
      leftReason: null,
      managerEmployeeId: 'emp_sara',
      contractType: 'CIVP',
      payRegime: 'CIVP',
      paymentMode: 'TRANSFER',
      fiscalId: null,
      feeWithholdingBps: null,
      startDate: '2026-09-01',
      endDate: '2027-08-31',
      trialEndDate: null,
      category: 'CIVP',
      workRegimeHours: 40,
      baseSalaryMillimes: 200_000,
      currency: 'TND',
      indemnities: [],
      contractHistory: [
        {
          id: 'ch_nour_1',
          contractType: 'CIVP',
          jobTitle: 'Assistante préparation',
          startDate: '2026-09-01',
          endDate: '2027-08-31',
        },
      ],
      isHeadOfHousehold: false,
      childrenCount: 0,
      emergencyName: 'Leila Jebali',
      emergencyPhone: '+21622110022',
      bankName: 'STB',
      iban: 'TN59 2000 0000 0000 0000 0011',
      status: 'ACTIVE',
      active: true,
      notes: 'Allocation CIVP — à valider par le comptable.',
      createdAt: new Date().toISOString(),
    },
  ]

  const employees: HrEmployee[] = (employeesRaw as Omit<HrEmployee, 'appAccess' | 'activityLog'>[]).map(
    (e) => ({
      ...e,
      appAccess: emptyAppAccess(),
      activityLog: [] as HrEmployee['activityLog'],
    }),
  )
  applySeedAppAccess(employees, directory)

  const balances: HrLeaveBalance[] = employees
    .filter((e) => e.active)
    .map((e) => ({
      id: id('bal'),
      employeeId: e.id,
      leaveTypeId: 'lt_annual',
      year: yearNow(),
      entitledDays: settings.defaultAnnualLeaveDays,
      usedDays: e.id === 'emp_sara' ? 4 : e.id === 'emp_karim' ? 2 : 0,
      remainingDays: 0,
      leaveTypeKey: 'annual',
      employeeName: e.fullName,
    }))
    .map((b) => ({ ...b, remainingDays: Math.round((b.entitledDays - b.usedDays) * 100) / 100 }))

  const requests: HrLeaveRequest[] = [
    {
      id: 'lr_1',
      employeeId: 'emp_sara',
      employeeName: 'Sara Ben Ali',
      leaveTypeId: 'lt_annual',
      leaveTypeKey: 'annual',
      startDate: '2026-12-20',
      endDate: '2026-12-24',
      days: 4,
      status: 'PENDING',
      reason: 'Vacances de fin d’année',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'lr_2',
      employeeId: 'emp_karim',
      employeeName: 'Karim Trabelsi',
      leaveTypeId: 'lt_sick',
      leaveTypeKey: 'sick',
      startDate: '2026-11-10',
      endDate: '2026-11-11',
      days: 2,
      status: 'APPROVED',
      reason: null,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'lr_3',
      employeeId: 'emp_amine',
      employeeName: 'Amine Gharbi',
      leaveTypeId: 'lt_annual',
      leaveTypeKey: 'annual',
      startDate: '2026-12-16',
      endDate: '2026-12-18',
      days: 3,
      status: 'APPROVED',
      reason: 'Récupération',
      createdAt: new Date().toISOString(),
    },
  ]

  const rules: HrTaskPayRule[] = [
    {
      id: 'rule_agent_confirm',
      name: 'Confirmation (agents)',
      eventType: 'ORDER_CONFIRMED',
      amountMillimes: 350,
      roleLabel: 'Agent',
      employeeId: null,
      employeeName: null,
      active: true,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'rule_amine_deliver',
      name: 'Livraison Amine',
      eventType: 'ORDER_DELIVERED',
      amountMillimes: 3500,
      roleLabel: null,
      employeeId: 'emp_amine',
      employeeName: 'Amine Gharbi',
      active: true,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'rule_pack',
      name: 'Emballage',
      eventType: 'ORDER_PACKED',
      amountMillimes: 250,
      roleLabel: 'Préparateur',
      employeeId: null,
      employeeName: null,
      active: false,
      createdAt: new Date().toISOString(),
    },
  ]

  const earnings: HrTaskEarning[] = []
  const dayIn = (year: number, monthIndex: number, d: number) =>
    new Date(year, monthIndex, Math.min(d, 28), 11, 0, 0).toISOString()
  // Spread across Oct / Nov / Dec so payroll runs show variable primes.
  for (const [monthIndex, count, statusBias] of [
    [9, 10, 8],
    [10, 12, 9],
    [11, 8, 5],
  ] as const) {
    for (let i = 1; i <= count; i++) {
      earnings.push({
        id: id('earn'),
        employeeId: 'emp_karim',
        employeeName: 'Karim Trabelsi',
        ruleId: 'rule_agent_confirm',
        eventType: 'ORDER_CONFIRMED',
        amountMillimes: 350,
        status: i <= statusBias ? 'INCLUDED' : 'PENDING',
        orderId: `ord_k_${monthIndex}_${i}`,
        orderLabel: `#10${monthIndex}${i}`,
        earnedAt: dayIn(2026, monthIndex, i),
        payslipId: null,
      })
    }
  }
  for (const [monthIndex, count] of [
    [9, 5],
    [10, 6],
    [11, 4],
  ] as const) {
    for (let i = 1; i <= count; i++) {
      earnings.push({
        id: id('earn'),
        employeeId: 'emp_amine',
        employeeName: 'Amine Gharbi',
        ruleId: 'rule_amine_deliver',
        eventType: 'ORDER_DELIVERED',
        amountMillimes: 3500,
        status: 'INCLUDED',
        orderId: `ord_a_${monthIndex}_${i}`,
        orderLabel: `#20${monthIndex}${i}`,
        earnedAt: dayIn(2026, monthIndex, i + 2),
        payslipId: null,
      })
    }
  }

  const empName = (employeeId: string) =>
    employees.find((e) => e.id === employeeId)?.fullName ?? '—'

  function requireEmployee(employeeId: string): HrEmployee {
    const row = employees.find((e) => e.id === employeeId)
    if (!row) throw new Error('Employee not found')
    return row
  }

  function cloneEmployee(row: HrEmployee): HrEmployee {
    return {
      ...row,
      indemnities: row.indemnities.map((i) => ({ ...i })),
      contractHistory: row.contractHistory.map((h) => ({ ...h })),
      appAccess: {
        ...row.appAccess,
        boutiqueIds: [...row.appAccess.boutiqueIds],
        boutiqueLabels: [...row.appAccess.boutiqueLabels],
      },
      activityLog: row.activityLog.map((a) => ({ ...a, meta: a.meta ? { ...a.meta } : undefined })),
    }
  }

  const seeded = seedMockPayroll(employees, earnings)
  const runs: HrPayrollRun[] = seeded.runs
  const linesByRun = seeded.linesByRun
  const advances: HrAdvance[] = seeded.advances
  const versionHistory = seeded.versionHistory
  const activityByRun = seeded.activityByRun

  function requireRun(runId: string): HrPayrollRun {
    const run = runs.find((r) => r.id === runId)
    if (!run) throw new Error('Payroll run not found')
    return run
  }

  function requireLines(runId: string): HrPayslipLine[] {
    const lines = linesByRun.get(runId)
    if (!lines) throw new Error('Payroll lines not found')
    return lines
  }

  function pushActivity(
    runId: string,
    entry: Omit<HrPayrollActivityEntry, 'id' | 'at' | 'userName'> & {
      userName?: string
      at?: string
    },
  ) {
    const list = activityByRun.get(runId) ?? []
    list.unshift({
      id: id('act'),
      payslipId: entry.payslipId,
      field: entry.field,
      before: entry.before,
      after: entry.after,
      userName: entry.userName ?? 'Sara Ben Ali',
      at: entry.at ?? new Date().toISOString(),
    })
    activityByRun.set(runId, list)
  }

  function detail(run: HrPayrollRun, lines: HrPayslipLine[]) {
    return detailFromRun(run, lines, versionHistory, activityByRun.get(run.id) ?? [])
  }

  function rebuildLine(
    prev: HrPayslipLine,
    patch: PatchHrPayslipInput,
    status: HrPayslipLine['status'] = prev.status,
  ): HrPayslipLine {
    const emp = employees.find((e) => e.id === prev.employeeId)
    const manualLines = [...(prev.linesJson.filter((l) => l.manual) ?? [])]
    if (patch.manualLine) {
      const signed =
        patch.manualLine.kind === 'RETENUE'
          ? -Math.abs(patch.manualLine.amountMillimes)
          : Math.abs(patch.manualLine.amountMillimes)
      manualLines.push({
        code: 'MAN',
        label: patch.manualLine.label,
        base: Math.abs(patch.manualLine.amountMillimes),
        rate: null,
        amount: signed,
        kind: patch.manualLine.kind,
        cnssSubject: patch.manualLine.cnssSubject,
        taxable: patch.manualLine.taxable,
        manual: true,
      })
    }
    const beforeNet = prev.netMillimes
    const next = buildPayslipLine({
      id: prev.id,
      runId: prev.runId,
      employeeId: prev.employeeId,
      employeeName: prev.employeeName,
      contractType: prev.contractType,
      payRegime: prev.payRegime,
      paymentMode: patch.paymentMode ?? prev.paymentMode,
      jobTitle: prev.jobTitle,
      startDate: prev.startDate,
      profile: prev.profile,
      baseSalaryMillimes: prev.baseSalaryMillimes,
      daysWorked: patch.daysWorked ?? prev.daysWorked,
      absenceDays: patch.absenceDays ?? prev.absenceDays,
      unpaidAbsenceMillimes: patch.unpaidAbsenceMillimes ?? prev.unpaidAbsenceMillimes,
      overtimeMillimes: patch.overtimeMillimes ?? prev.overtimeMillimes,
      variablePrimesMillimes: patch.variablePrimesMillimes ?? prev.variablePrimesMillimes,
      exceptionalBonusMillimes: patch.exceptionalBonusMillimes ?? prev.exceptionalBonusMillimes,
      advancesMillimes: patch.advancesMillimes ?? prev.advancesMillimes,
      loanRepayMillimes: patch.loanRepayMillimes ?? prev.loanRepayMillimes,
      status,
      params: prev.parameterSnapshot,
      isHeadOfHousehold: emp?.isHeadOfHousehold,
      childrenCount: emp?.childrenCount,
      allowances: emp?.indemnities.map((i) => ({
        label: i.label,
        amountMillimes: i.amountMillimes,
        cnssSubject: i.cnssSubject,
        taxable: i.taxable,
      })),
      manualLines,
      fiscalId: prev.fiscalId,
      invoiceRef: patch.invoiceRef !== undefined ? patch.invoiceRef : prev.invoiceRef,
      feeWithholdingBps: emp?.feeWithholdingBps,
      version: prev.version,
      previousVersionId: prev.previousVersionId,
      reopenReason: prev.reopenReason,
      isRegularisation: prev.isRegularisation,
      excluded: patch.excluded ?? prev.excluded,
      paidAt: prev.paidAt,
      paidByName: prev.paidByName,
      chequeNumber: prev.chequeNumber,
      lastRecalc: {
        beforeNet,
        afterNet: 0,
        at: new Date().toISOString(),
      },
    })
    return {
      ...next,
      lastRecalc: {
        beforeNet,
        afterNet: next.netMillimes,
        at: new Date().toISOString(),
      },
    }
  }

  return {
    mode: 'mock',

    async getSettings() {
      await delay()
      return { ...settings }
    },

    async patchSettings(input: PatchHrSettingsInput) {
      await delay()
      settings = { ...settings, ...input }
      return { ...settings }
    },

    async listEmployees() {
      await delay()
      return employees.map((e) => cloneEmployee(e))
    },

    async upsertEmployee(existingId, input: UpsertHrEmployeeInput) {
      await delay()
      const firstName = input.firstName.trim()
      const lastName = input.lastName.trim()
      const fullName = `${firstName} ${lastName}`.trim()
      const status = input.status
      const activeFromStatus =
        status != null ? status === 'ACTIVE' || status === 'ON_LEAVE' : undefined
      if (existingId) {
        const i = employees.findIndex((e) => e.id === existingId)
        if (i < 0) throw new Error('Employee not found')
        const prev = employees[i]!
        const next: HrEmployee = {
          ...prev,
          firstName,
          lastName,
          fullName,
          email: input.email?.trim() || null,
          phone: input.phone?.trim() || null,
          birthDate: input.birthDate ?? prev.birthDate,
          cin: input.cin ?? prev.cin,
          address: input.address ?? prev.address,
          photoUrl: input.photoUrl ?? prev.photoUrl,
          jobTitle: input.jobTitle.trim(),
          roleLabel: input.roleLabel?.trim() || null,
          teamLabel: input.teamLabel ?? prev.teamLabel,
          warehouseLabel: input.warehouseLabel ?? prev.warehouseLabel,
          warehouseId: input.warehouseId ?? prev.warehouseId,
          workTeamId: input.workTeamId ?? prev.workTeamId,
          hireDate: input.hireDate ?? prev.hireDate ?? input.startDate,
          seniorityDate: input.seniorityDate ?? prev.seniorityDate ?? input.startDate,
          leftAt: input.leftAt ?? prev.leftAt,
          leftReason: input.leftReason ?? prev.leftReason,
          managerEmployeeId: input.managerEmployeeId ?? prev.managerEmployeeId,
          contractType: input.contractType,
          payRegime: input.payRegime ?? prev.payRegime ?? defaultPayRegime(input.contractType),
          paymentMode: input.paymentMode ?? prev.paymentMode ?? 'TRANSFER',
          startDate: input.startDate,
          endDate: input.endDate || null,
          trialEndDate: input.trialEndDate ?? prev.trialEndDate,
          category: input.category ?? prev.category,
          workRegimeHours: input.workRegimeHours ?? prev.workRegimeHours,
          baseSalaryMillimes: input.baseSalaryMillimes,
          indemnities: input.indemnities ?? prev.indemnities,
          isHeadOfHousehold: input.isHeadOfHousehold ?? prev.isHeadOfHousehold,
          childrenCount: input.childrenCount ?? prev.childrenCount,
          emergencyName: input.emergencyName ?? prev.emergencyName,
          emergencyPhone: input.emergencyPhone ?? prev.emergencyPhone,
          bankName: input.bankName ?? prev.bankName,
          iban: input.iban ?? prev.iban,
          fiscalId: input.fiscalId !== undefined ? input.fiscalId : prev.fiscalId,
          feeWithholdingBps:
            input.feeWithholdingBps !== undefined ? input.feeWithholdingBps : prev.feeWithholdingBps,
          status: status ?? prev.status,
          active: input.active ?? activeFromStatus ?? prev.active,
          notes: input.notes ?? prev.notes,
          appAccess: prev.appAccess,
          activityLog: prev.activityLog,
        }
        if (status && status !== prev.status) {
          pushEmployeeActivity(next, 'STATUS_CHANGED', { status })
        } else {
          pushEmployeeActivity(next, 'UPDATED')
        }
        employees[i] = next
        return cloneEmployee(next)
      }
      const row: HrEmployee = {
        id: id('emp'),
        userId: null,
        firstName,
        lastName,
        fullName,
        email: input.email?.trim() || null,
        phone: input.phone?.trim() || null,
        birthDate: input.birthDate ?? null,
        cin: input.cin ?? null,
        address: input.address ?? null,
        photoUrl: input.photoUrl ?? null,
        jobTitle: input.jobTitle.trim(),
        roleLabel: input.roleLabel?.trim() || null,
        teamLabel: input.teamLabel ?? null,
        warehouseLabel: input.warehouseLabel ?? null,
        warehouseId: input.warehouseId ?? null,
        workTeamId: input.workTeamId ?? null,
        hireDate: input.hireDate ?? input.startDate,
        seniorityDate: input.seniorityDate ?? input.startDate,
        leftAt: input.leftAt ?? null,
        leftReason: input.leftReason ?? null,
        managerEmployeeId: input.managerEmployeeId ?? null,
        contractType: input.contractType,
        payRegime: input.payRegime ?? defaultPayRegime(input.contractType),
        paymentMode: input.paymentMode ?? 'TRANSFER',
        startDate: input.startDate,
        endDate: input.endDate || null,
        trialEndDate: input.trialEndDate ?? null,
        category: input.category ?? 'Non-cadre',
        workRegimeHours: input.workRegimeHours ?? 40,
        baseSalaryMillimes: input.baseSalaryMillimes,
        currency: 'TND',
        indemnities: input.indemnities ?? [],
        contractHistory: [
          {
            id: id('ch'),
            contractType: input.contractType,
            jobTitle: input.jobTitle.trim(),
            startDate: input.startDate,
            endDate: input.endDate || null,
          },
        ],
        isHeadOfHousehold: input.isHeadOfHousehold ?? false,
        childrenCount: input.childrenCount ?? 0,
        emergencyName: input.emergencyName ?? null,
        emergencyPhone: input.emergencyPhone ?? null,
        bankName: input.bankName ?? null,
        iban: input.iban ?? null,
        fiscalId: input.fiscalId ?? null,
        feeWithholdingBps: input.feeWithholdingBps ?? null,
        status: status ?? 'ACTIVE',
        active: input.active ?? activeFromStatus ?? true,
        notes: input.notes ?? null,
        appAccess: emptyAppAccess(),
        activityLog: [],
        createdAt: new Date().toISOString(),
      }
      pushEmployeeActivity(row, 'CREATED')
      employees.push(row)
      balances.push({
        id: id('bal'),
        employeeId: row.id,
        leaveTypeId: 'lt_annual',
        year: yearNow(),
        entitledDays: settings.defaultAnnualLeaveDays,
        usedDays: 0,
        remainingDays: settings.defaultAnnualLeaveDays,
        leaveTypeKey: 'annual',
        employeeName: row.fullName,
      })
      return cloneEmployee(row)
    },

    async setEmployeeActive(employeeId, active) {
      await delay()
      const row = requireEmployee(employeeId)
      row.active = active
      row.status = active ? 'ACTIVE' : 'LEFT'
      pushEmployeeActivity(row, 'STATUS_CHANGED', { status: row.status })
      return cloneEmployee(row)
    },

    async listLinkableMembers() {
      await delay(180)
      return directory
        .filter((m) => !m.linkedEmployeeId && !m.disabledAt)
        .map((m) => ({
          userId: m.userId,
          membershipId: m.membershipId,
          fullName: m.fullName,
          email: m.email,
          avatarUrl: m.avatarUrl,
          role: m.role,
          allBrands: m.allBrands,
          boutiqueIds: [...m.boutiqueIds],
          boutiqueLabels: [...m.boutiqueLabels],
          lastActiveAt: m.lastActiveAt,
        }))
    },

    async linkEmployeeUser(employeeId, userId) {
      await delay()
      const row = requireEmployee(employeeId)
      if (row.userId || row.appAccess.state === 'LINKED' || row.appAccess.state === 'INVITED') {
        throw new HrAccessError(
          'hr.alreadyLinked',
          'Cet employé a déjà un compte lié ou une invitation en cours.',
        )
      }
      const member = directory.find((m) => m.userId === userId)
      if (!member) throw new HrAccessError('hr.memberNotFound', 'Membre introuvable.')
      if (member.linkedEmployeeId) {
        throw new HrAccessError(
          'hr.userAlreadyLinked',
          'Ce compte est déjà lié à un autre employé.',
        )
      }
      if (member.disabledAt) {
        throw new HrAccessError('hr.memberDisabled', 'Ce compte est désactivé.')
      }
      member.linkedEmployeeId = employeeId
      row.userId = member.userId
      row.appAccess = accessFromMember(member, 'LINKED')
      pendingInvites.delete(employeeId)
      pushEmployeeActivity(row, 'APP_LINKED', { email: member.email, name: member.fullName })
      return cloneEmployee(row)
    },

    async unlinkEmployeeUser(employeeId) {
      await delay()
      const row = requireEmployee(employeeId)
      if (!row.userId) {
        throw new HrAccessError('hr.notLinked', 'Aucun compte lié.')
      }
      const member = directory.find((m) => m.userId === row.userId)
      if (member) member.linkedEmployeeId = null
      const email = row.appAccess.email ?? ''
      row.userId = null
      row.appAccess = emptyAppAccess()
      pushEmployeeActivity(row, 'APP_UNLINKED', { email })
      return cloneEmployee(row)
    },

    async inviteEmployeeAppAccess(employeeId, input: HrInviteAppAccessInput) {
      await delay()
      const row = requireEmployee(employeeId)
      if (row.userId || row.appAccess.state === 'LINKED') {
        throw new HrAccessError('hr.alreadyLinked', 'Cet employé a déjà un compte lié.')
      }
      const email = input.email.trim().toLowerCase()
      if (!email) throw new HrAccessError('hr.emailRequired', 'E-mail obligatoire.')
      assertEmailNotOtherCompany(email)
      if (directory.some((m) => m.email.toLowerCase() === email && m.linkedEmployeeId)) {
        throw new HrAccessError(
          'team.alreadyMember',
          'Cet utilisateur est déjà membre de l’espace.',
        )
      }
      if ([...pendingInvites.values()].some((p) => p.email === email && p.employeeId !== employeeId)) {
        throw new HrAccessError(
          'team.invitePending',
          'Une invitation est déjà en attente pour cet email.',
        )
      }
      const isAdmin = input.role === 'TENANT_ADMIN'
      const allBrands = isAdmin ? true : input.allBrands
      const boutiqueIds = allBrands ? [] : [...input.boutiqueIds]
      const boutiqueLabels = boutiqueIds.map(
        (bid) => HR_MOCK_BOUTIQUES.find((b) => b.id === bid)?.name ?? bid,
      )
      const inviteId = id('inv')
      const createdAt = new Date().toISOString()
      pendingInvites.set(employeeId, {
        id: inviteId,
        employeeId,
        email,
        role: input.role,
        allBrands,
        boutiqueIds,
        boutiqueLabels,
        createdAt,
      })
      row.appAccess = {
        ...emptyAppAccess(),
        state: 'INVITED',
        email,
        role: input.role,
        allBrands,
        boutiqueIds,
        boutiqueLabels,
        invitedAt: createdAt,
        invitationId: inviteId,
      }
      pushEmployeeActivity(row, 'APP_INVITED', { email, role: input.role })
      return cloneEmployee(row)
    },

    async resendEmployeeInvite(employeeId) {
      await delay()
      const row = requireEmployee(employeeId)
      const invite = pendingInvites.get(employeeId)
      if (!invite || row.appAccess.state !== 'INVITED') {
        throw new HrAccessError('team.inviteNotFound', 'Invitation introuvable')
      }
      invite.createdAt = new Date().toISOString()
      row.appAccess = {
        ...row.appAccess,
        invitedAt: invite.createdAt,
      }
      pushEmployeeActivity(row, 'APP_INVITE_RESENT', { email: invite.email })
      return cloneEmployee(row)
    },

    async cancelEmployeeInvite(employeeId) {
      await delay()
      const row = requireEmployee(employeeId)
      const invite = pendingInvites.get(employeeId)
      if (!invite || row.appAccess.state !== 'INVITED') {
        throw new HrAccessError('team.inviteNotFound', 'Invitation introuvable')
      }
      const email = invite.email
      pendingInvites.delete(employeeId)
      row.appAccess = emptyAppAccess()
      pushEmployeeActivity(row, 'APP_INVITE_CANCELLED', { email })
      return cloneEmployee(row)
    },

    async updateEmployeeAppAccess(employeeId, input: HrUpdateAppAccessInput) {
      await delay()
      const row = requireEmployee(employeeId)
      if (row.appAccess.state !== 'LINKED' && row.appAccess.state !== 'DISABLED') {
        throw new HrAccessError('hr.notLinked', 'Aucun compte lié.')
      }
      const member = directory.find((m) => m.userId === row.userId)
      if (!member) throw new HrAccessError('hr.memberNotFound', 'Membre introuvable.')
      if (member.role === 'OWNER') {
        throw new HrAccessError('hr.ownerReadonly', 'Le rôle Propriétaire ne peut pas être modifié ici.')
      }
      const prevRole = member.role
      const isAdmin = input.role === 'TENANT_ADMIN'
      member.role = input.role
      member.allBrands = isAdmin ? true : input.allBrands
      member.boutiqueIds = member.allBrands ? [] : [...input.boutiqueIds]
      member.boutiqueLabels = member.boutiqueIds.map(
        (bid) => HR_MOCK_BOUTIQUES.find((b) => b.id === bid)?.name ?? bid,
      )
      row.appAccess = accessFromMember(
        member,
        row.appAccess.state === 'DISABLED' ? 'DISABLED' : 'LINKED',
      )
      if (prevRole !== input.role) {
        pushEmployeeActivity(row, 'APP_ROLE_CHANGED', { role: input.role })
      } else {
        pushEmployeeActivity(row, 'APP_BRANDS_CHANGED')
      }
      return cloneEmployee(row)
    },

    async disableEmployeeAppAccess(employeeId) {
      await delay()
      const row = requireEmployee(employeeId)
      if (row.appAccess.state !== 'LINKED' && row.appAccess.state !== 'DISABLED') {
        throw new HrAccessError('hr.notLinked', 'Aucun compte lié.')
      }
      const member = directory.find((m) => m.userId === row.userId)
      if (!member) throw new HrAccessError('hr.memberNotFound', 'Membre introuvable.')
      if (member.role === 'OWNER') {
        throw new HrAccessError('hr.ownerReadonly', 'Le compte Propriétaire ne peut pas être désactivé ici.')
      }
      const at = new Date().toISOString()
      member.disabledAt = at
      row.appAccess = accessFromMember(member, 'DISABLED')
      pushEmployeeActivity(row, 'APP_DISABLED', { email: member.email })
      return cloneEmployee(row)
    },

    async listLeaveTypes() {
      await delay()
      return leaveTypes
        .filter((t) => t.active)
        .slice()
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((t) => ({ ...t }))
    },

    async upsertLeaveType(existingId: string | null, input: UpsertHrLeaveTypeInput) {
      await delay()
      if (existingId) {
        const i = leaveTypes.findIndex((t) => t.id === existingId)
        if (i < 0) throw new Error('Leave type not found')
        const prev = leaveTypes[i]!
        leaveTypes[i] = {
          ...prev,
          key: input.key.trim() || prev.key,
          nameFr: input.nameFr.trim(),
          nameEn: input.nameEn ?? prev.nameEn,
          nameAr: input.nameAr ?? prev.nameAr,
          color: input.color,
          paid: input.paid,
          deductsBalance: input.deductsBalance,
          requiresApproval: input.requiresApproval,
          requiresDocument: input.requiresDocument,
          sortOrder: input.sortOrder ?? prev.sortOrder,
          active: input.active ?? prev.active,
        }
        return { ...leaveTypes[i]! }
      }
      const row: HrLeaveType = {
        id: id('lt'),
        key: input.key.trim() || `type_${leaveTypes.length + 1}`,
        nameFr: input.nameFr.trim(),
        nameEn: input.nameEn ?? null,
        nameAr: input.nameAr ?? null,
        color: input.color,
        paid: input.paid,
        deductsBalance: input.deductsBalance,
        requiresApproval: input.requiresApproval,
        requiresDocument: input.requiresDocument,
        sortOrder: input.sortOrder ?? leaveTypes.length + 1,
        active: input.active ?? true,
      }
      leaveTypes.push(row)
      return { ...row }
    },

    async setLeaveTypeActive(leaveTypeId: string, active: boolean) {
      await delay()
      const row = leaveTypes.find((t) => t.id === leaveTypeId)
      if (!row) throw new Error('Leave type not found')
      row.active = active
      return { ...row }
    },

    async listPublicHolidays(year?: number) {
      await delay()
      const y = year ?? yearNow()
      return holidays
        .filter((h) => h.year === y)
        .slice()
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((h) => ({ ...h }))
    },

    async upsertPublicHoliday(existingId: string | null, input: UpsertHrPublicHolidayInput) {
      await delay()
      const date = input.date.trim()
      const year = Number(date.slice(0, 4))
      if (existingId) {
        const i = holidays.findIndex((h) => h.id === existingId)
        if (i < 0) throw new Error('Holiday not found')
        holidays[i] = {
          ...holidays[i]!,
          date,
          year,
          nameFr: input.nameFr.trim(),
          nameEn: input.nameEn ?? holidays[i]!.nameEn,
          nameAr: input.nameAr ?? holidays[i]!.nameAr,
          kind: input.kind,
        }
        return { ...holidays[i]! }
      }
      const row: HrPublicHoliday = {
        id: id('hol'),
        date,
        year,
        nameFr: input.nameFr.trim(),
        nameEn: input.nameEn ?? null,
        nameAr: input.nameAr ?? null,
        kind: input.kind,
      }
      holidays.push(row)
      return { ...row }
    },

    async deletePublicHoliday(holidayId: string) {
      await delay()
      holidays = holidays.filter((h) => h.id !== holidayId)
    },

    async importPublicHolidaysNextYear(fromYear: number) {
      await delay()
      const nextYear = fromYear + 1
      const fixed = holidays.filter((h) => h.year === fromYear && h.kind === 'FIXED')
      const created: HrPublicHoliday[] = []
      for (const h of fixed) {
        const nextDate = `${nextYear}${h.date.slice(4)}`
        if (holidays.some((x) => x.date === nextDate && x.kind === 'FIXED')) continue
        const row: HrPublicHoliday = {
          id: id('hol'),
          date: nextDate,
          year: nextYear,
          nameFr: h.nameFr,
          nameEn: h.nameEn,
          nameAr: h.nameAr,
          kind: 'FIXED',
        }
        holidays.push(row)
        created.push({ ...row })
      }
      return created
    },

    async listPayrollParameterSets() {
      await delay()
      return parameterSets
        .slice()
        .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))
        .map(cloneParamSet)
    },

    async getPayrollParameterSet(setId: string) {
      await delay()
      const row = parameterSets.find((s) => s.id === setId)
      if (!row) throw new Error('Parameter set not found')
      return cloneParamSet(row)
    },

    async createPayrollParameterSet(input: CreateHrPayrollParameterSetInput) {
      await delay()
      const source = activeParamSet()
      if (parameterSets.some((s) => s.effectiveFrom === input.effectiveFrom)) {
        throw new Error('A parameter set already exists for this date')
      }
      const row = cloneParamSet(source)
      row.id = id('hr_params')
      row.effectiveFrom = input.effectiveFrom
      row.status = 'PENDING_ACCOUNTANT'
      row.validatedBy = null
      row.validatedAt = null
      row.disclaimer = 'À valider par votre comptable'
      parameterSets.push(row)
      return cloneParamSet(row)
    },

    async updatePayrollParameterSet(setId: string, input: PatchHrPayrollParameterSetInput) {
      await delay()
      const i = parameterSets.findIndex((s) => s.id === setId)
      if (i < 0) throw new Error('Parameter set not found')
      const prev = parameterSets[i]!
      if (prev.status === 'VALIDATED') {
        throw new Error('Validated parameter sets cannot be edited')
      }
      parameterSets[i] = cloneParamSet({ ...prev, ...input, id: prev.id, status: prev.status })
      return cloneParamSet(parameterSets[i]!)
    },

    async validatePayrollParameterSet(setId: string, validatedBy = 'Comptable démo') {
      await delay()
      const row = parameterSets.find((s) => s.id === setId)
      if (!row) throw new Error('Parameter set not found')
      row.status = 'VALIDATED'
      row.validatedBy = validatedBy
      row.validatedAt = new Date().toISOString()
      row.disclaimer = `Validé par ${validatedBy}`
      return cloneParamSet(row)
    },

    async listLeaveBalances(year = yearNow()) {
      await delay()
      return balances
        .filter((b) => b.year === year)
        .map((b) => ({
          ...b,
          employeeName: empName(b.employeeId),
          remainingDays: Math.round((b.entitledDays - b.usedDays) * 100) / 100,
        }))
    },

    async listLeaveRequests() {
      await delay()
      return requests.map((r) => ({ ...r, employeeName: empName(r.employeeId) }))
    },

    async createLeaveRequest(input: CreateHrLeaveRequestInput) {
      await delay()
      const lt = leaveTypes.find((t) => t.id === input.leaveTypeId)
      if (!lt) throw new Error('Leave type not found')
      const row: HrLeaveRequest = {
        id: id('lr'),
        employeeId: input.employeeId,
        employeeName: empName(input.employeeId),
        leaveTypeId: input.leaveTypeId,
        leaveTypeKey: lt.key,
        startDate: input.startDate,
        endDate: input.endDate,
        days: input.days,
        status: 'PENDING',
        reason: input.reason ?? null,
        createdAt: new Date().toISOString(),
      }
      requests.unshift(row)
      return { ...row }
    },

    async decideLeaveRequest(requestId, status, _note) {
      await delay()
      const row = requests.find((r) => r.id === requestId)
      if (!row) throw new Error('Request not found')
      if (row.status !== 'PENDING') throw new Error('Already decided')
      row.status = status
      if (status === 'APPROVED') {
        const bal = balances.find(
          (b) =>
            b.employeeId === row.employeeId &&
            b.leaveTypeId === row.leaveTypeId &&
            b.year === yearNow(),
        )
        if (bal) bal.usedDays = Math.round((bal.usedDays + row.days) * 100) / 100
      }
      return { ...row, employeeName: empName(row.employeeId) }
    },

    async listTaskPayRules() {
      await delay()
      return rules.map((r) => ({
        ...r,
        employeeName: r.employeeId ? empName(r.employeeId) : null,
      }))
    },

    async upsertTaskPayRule(existingId, input: UpsertHrTaskPayRuleInput) {
      await delay()
      if (existingId) {
        const i = rules.findIndex((r) => r.id === existingId)
        if (i < 0) throw new Error('Rule not found')
        const next: HrTaskPayRule = {
          ...rules[i]!,
          name: input.name.trim(),
          eventType: input.eventType,
          amountMillimes: input.amountMillimes,
          roleLabel: input.roleLabel?.trim() || null,
          employeeId: input.employeeId || null,
          employeeName: input.employeeId ? empName(input.employeeId) : null,
          active: input.active ?? rules[i]!.active,
        }
        rules[i] = next
        return { ...next }
      }
      const row: HrTaskPayRule = {
        id: id('rule'),
        name: input.name.trim(),
        eventType: input.eventType,
        amountMillimes: input.amountMillimes,
        roleLabel: input.roleLabel?.trim() || null,
        employeeId: input.employeeId || null,
        employeeName: input.employeeId ? empName(input.employeeId) : null,
        active: input.active ?? true,
        createdAt: new Date().toISOString(),
      }
      rules.push(row)
      return { ...row }
    },

    async setTaskPayRuleActive(ruleId, active) {
      await delay()
      const row = rules.find((r) => r.id === ruleId)
      if (!row) throw new Error('Rule not found')
      row.active = active
      return { ...row, employeeName: row.employeeId ? empName(row.employeeId) : null }
    },

    async listTaskEarnings(employeeId) {
      await delay()
      return earnings
        .filter((e) => (employeeId ? e.employeeId === employeeId : true))
        .map((e) => ({ ...e, employeeName: empName(e.employeeId) }))
        .sort((a, b) => b.earnedAt.localeCompare(a.earnedAt))
    },

    async listPayrollRuns() {
      await delay()
      return [...runs]
        .map((r) => ({ ...r }))
        .sort((a, b) => b.periodMonth.localeCompare(a.periodMonth))
    },

    async getPayrollRun(runId) {
      await delay()
      return detail(requireRun(runId), requireLines(runId))
    },

    async preparePayrollRun(periodMonth) {
      await delay()
      const existing = runs.find((r) => r.periodMonth === periodMonth)
      if (existing) return detail(existing, requireLines(existing.id))
      const runId = `run_${periodMonth.replace('-', '_')}`
      const active = employees.filter((e) => e.active)
      const lines = active.map((e) => {
        const payRegime = e.payRegime ?? defaultPayRegime(e.contractType)
        return buildPayslipLine({
          id: `psl_${runId}_${e.id}`,
          runId,
          employeeId: e.id,
          employeeName: e.fullName,
          contractType: e.contractType,
          payRegime,
          paymentMode: e.paymentMode ?? (payRegime === 'PRESTATAIRE' ? 'CASH' : 'TRANSFER'),
          jobTitle: e.jobTitle,
          startDate: e.startDate,
          profile: {
            cinMasked: maskCin(e.cin),
            cnssMasked: payRegime === 'PRESTATAIRE' ? '—' : '•••-••-0000',
            category: e.category,
            workRegimeHours: e.workRegimeHours,
            transportIndemnityMillimes:
              e.indemnities.find((x) => /transport/i.test(x.label))?.amountMillimes ?? 0,
            presenceBonusMillimes:
              e.indemnities.find((x) => /présence|presence/i.test(x.label))?.amountMillimes ?? 0,
          },
          baseSalaryMillimes: e.baseSalaryMillimes,
          daysWorked: 22,
          absenceDays: 0,
          unpaidAbsenceMillimes: 0,
          overtimeMillimes: 0,
          variablePrimesMillimes: sumVariablePrimesForMonth(earnings, e.id, periodMonth),
          exceptionalBonusMillimes: 0,
          advancesMillimes: 0,
          loanRepayMillimes: 0,
          status: 'DRAFT',
          params: cloneParamSet(activeParamSet()),
          isHeadOfHousehold: e.isHeadOfHousehold,
          childrenCount: e.childrenCount,
          allowances: e.indemnities.map((i) => ({
            label: i.label,
            amountMillimes: i.amountMillimes,
            cnssSubject: i.cnssSubject,
            taxable: i.taxable,
          })),
          fiscalId: e.fiscalId,
          feeWithholdingBps: e.feeWithholdingBps,
        })
      })
      const now = new Date().toISOString()
      const run: HrPayrollRun = {
        id: runId,
        periodMonth,
        status: 'DRAFT',
        employeeCount: lines.length,
        grossTotalMillimes: 0,
        employerChargesMillimes: 0,
        netTotalMillimes: 0,
        salariedNetMillimes: 0,
        prestataireNetMillimes: 0,
        byPaymentMode: { TRANSFER: 0, CASH: 0, CHEQUE: 0 },
        paidAt: null,
        paymentMode: null,
        lockedAt: null,
        lockedByName: null,
        createdAt: now,
        updatedAt: now,
      }
      const next = recomputeRunTotals(run, lines)
      runs.push(next)
      linesByRun.set(runId, lines)
      activityByRun.set(runId, [])
      pushActivity(runId, {
        payslipId: null,
        field: 'run',
        before: '—',
        after: 'DRAFT',
      })
      return detail(next, lines)
    },

    async calculatePayrollRun(runId) {
      await delay()
      const run = requireRun(runId)
      if (run.status === 'VALIDATED' || run.status === 'PAID') {
        throw new Error('Run is locked')
      }
      const before = run.status
      const lines = requireLines(runId).map((l) => ({ ...l, status: 'CALCULATED' as const }))
      linesByRun.set(runId, lines)
      const next = { ...recomputeRunTotals(run, lines), status: 'CALCULATED' as const }
      Object.assign(run, next)
      pushActivity(runId, { payslipId: null, field: 'status', before, after: 'CALCULATED' })
      return detail(run, lines)
    },

    async reviewPayrollRun(runId) {
      await delay()
      const run = requireRun(runId)
      if (run.status !== 'CALCULATED') throw new Error('Calculate first')
      const lines = requireLines(runId).map((l) => ({ ...l, status: 'VERIFIED' as const }))
      linesByRun.set(runId, lines)
      const before = run.status
      run.status = 'VERIFIED'
      run.updatedAt = new Date().toISOString()
      pushActivity(runId, { payslipId: null, field: 'status', before, after: 'VERIFIED' })
      return detail(run, lines)
    },

    async validatePayrollRun(runId) {
      await delay()
      const run = requireRun(runId)
      if (run.status !== 'VERIFIED' && run.status !== 'CALCULATED') {
        throw new Error('Review first')
      }
      const missingRib = requireLines(runId).filter(
        (l) =>
          !l.excluded &&
          l.paymentMode === 'TRANSFER' &&
          !employees.find((e) => e.id === l.employeeId)?.iban,
      )
      if (missingRib.length > 0) {
        throw new Error(
          `RIB manquant pour : ${missingRib.map((l) => l.employeeName).join(', ')}`,
        )
      }
      const now = new Date().toISOString()
      const lines = requireLines(runId).map((l) => ({ ...l, status: 'VALIDATED' as const }))
      linesByRun.set(runId, lines)
      const before = run.status
      run.status = 'VALIDATED'
      run.lockedAt = now
      run.lockedByName = 'Sara Ben Ali'
      run.updatedAt = now
      pushActivity(runId, { payslipId: null, field: 'status', before, after: 'VALIDATED' })
      return detail(run, lines)
    },

    async reopenPayrollRun(runId, input: ReopenHrPayrollInput) {
      await delay()
      const run = requireRun(runId)
      if (run.status !== 'VALIDATED' && run.status !== 'PAID') {
        throw new Error('Only validated or paid runs can be reopened')
      }
      const reason = input.reason.trim()
      if (!reason) throw new Error('Reason required')
      const wasPaid = run.status === 'PAID'
      const lines = requireLines(runId)
      const nextLines = lines.map((l) => {
        const oldId = `${l.id}_v${l.version}`
        const archived: HrPayslipLine = {
          ...l,
          id: oldId,
          status: l.status,
        }
        const hist = versionHistory.get(l.id) ?? []
        hist.push(archived)
        versionHistory.set(l.id, hist)
        const rebuilt = rebuildLine(
          {
            ...l,
            version: l.version + 1,
            previousVersionId: oldId,
            reopenReason: reason,
            paidAt: null,
            paidByName: null,
            chequeNumber: null,
            status: 'CALCULATED',
          },
          {},
          'CALCULATED',
        )
        if (wasPaid) {
          const diff = rebuilt.netMillimes - l.netMillimes
          if (diff !== 0) {
            const label =
              diff > 0 ? 'Complément à payer' : 'Trop-perçu à retenir le mois prochain'
            rebuilt.linesJson = [
              ...rebuilt.linesJson,
              {
                code: 'REG',
                label,
                base: Math.abs(diff),
                rate: null,
                amount: diff,
                kind: diff > 0 ? 'GAIN' : 'RETENUE',
                cnssSubject: false,
                taxable: false,
                manual: true,
              },
            ]
            rebuilt.netMillimes = Math.max(0, rebuilt.netMillimes)
            rebuilt.isRegularisation = true
          }
        }
        return rebuilt
      })
      linesByRun.set(runId, nextLines)
      const before = run.status
      Object.assign(run, {
        ...recomputeRunTotals(run, nextLines),
        status: 'CALCULATED' as const,
        lockedAt: null,
        lockedByName: null,
        paidAt: null,
        paymentMode: null,
      })
      pushActivity(runId, {
        payslipId: null,
        field: 'reopen',
        before,
        after: reason,
      })
      return detail(run, nextLines)
    },

    async deletePayrollRun(runId) {
      await delay()
      const run = requireRun(runId)
      if (run.status !== 'DRAFT') throw new Error('Only draft runs can be deleted')
      const i = runs.findIndex((r) => r.id === runId)
      if (i >= 0) runs.splice(i, 1)
      linesByRun.delete(runId)
      activityByRun.delete(runId)
    },

    async patchPayslip(runId, payslipId, input: PatchHrPayslipInput) {
      await delay()
      const run = requireRun(runId)
      if (run.status === 'VALIDATED' || run.status === 'PAID') {
        throw new Error('Run is locked')
      }
      const lines = requireLines(runId)
      const idx = lines.findIndex((l) => l.id === payslipId)
      if (idx < 0) throw new Error('Payslip not found')
      const prev = lines[idx]!
      const next = rebuildLine(prev, input, run.status === 'DRAFT' ? 'DRAFT' : 'CALCULATED')
      for (const key of Object.keys(input) as Array<keyof PatchHrPayslipInput>) {
        if (input[key] === undefined) continue
        pushActivity(runId, {
          payslipId,
          field: String(key),
          before: String((prev as Record<string, unknown>)[key as string] ?? '—'),
          after: String(
            key === 'manualLine'
              ? input.manualLine?.label
              : (next as Record<string, unknown>)[key as string] ?? input[key],
          ),
        })
      }
      lines[idx] = next
      linesByRun.set(runId, lines)
      Object.assign(run, recomputeRunTotals(run, lines))
      if (run.status === 'VERIFIED') run.status = 'CALCULATED'
      return detail(run, lines)
    },

    async addEmployeeToPayrollRun(runId, employeeId) {
      await delay()
      const run = requireRun(runId)
      if (run.status === 'VALIDATED' || run.status === 'PAID') {
        throw new Error('Run is locked')
      }
      const e = employees.find((x) => x.id === employeeId)
      if (!e) throw new Error('Employee not found')
      const lines = requireLines(runId)
      if (lines.some((l) => l.employeeId === employeeId && !l.excluded)) {
        throw new Error('Employee already in run')
      }
      const payRegime = e.payRegime ?? defaultPayRegime(e.contractType)
      const line = buildPayslipLine({
        id: `psl_${runId}_${e.id}`,
        runId,
        employeeId: e.id,
        employeeName: e.fullName,
        contractType: e.contractType,
        payRegime,
        paymentMode: e.paymentMode ?? (payRegime === 'PRESTATAIRE' ? 'CASH' : 'TRANSFER'),
        jobTitle: e.jobTitle,
        startDate: e.startDate,
        profile: {
          cinMasked: maskCin(e.cin),
          cnssMasked: payRegime === 'PRESTATAIRE' ? '—' : '•••-••-0000',
          category: e.category,
          workRegimeHours: e.workRegimeHours,
          transportIndemnityMillimes:
            e.indemnities.find((x) => /transport/i.test(x.label))?.amountMillimes ?? 0,
          presenceBonusMillimes:
            e.indemnities.find((x) => /présence|presence/i.test(x.label))?.amountMillimes ?? 0,
        },
        baseSalaryMillimes: e.baseSalaryMillimes,
        daysWorked: 10,
        absenceDays: 0,
        unpaidAbsenceMillimes: 0,
        overtimeMillimes: 0,
        variablePrimesMillimes: sumVariablePrimesForMonth(earnings, e.id, run.periodMonth),
        exceptionalBonusMillimes: 0,
        advancesMillimes: 0,
        loanRepayMillimes: 0,
        status: run.status === 'DRAFT' ? 'DRAFT' : 'CALCULATED',
        params: cloneParamSet(activeParamSet()),
        isHeadOfHousehold: e.isHeadOfHousehold,
        childrenCount: e.childrenCount,
        allowances: e.indemnities.map((i) => ({
          label: i.label,
          amountMillimes: i.amountMillimes,
          cnssSubject: i.cnssSubject,
          taxable: i.taxable,
        })),
        fiscalId: e.fiscalId,
        feeWithholdingBps: e.feeWithholdingBps,
      })
      lines.push(line)
      linesByRun.set(runId, lines)
      Object.assign(run, recomputeRunTotals(run, lines))
      pushActivity(runId, {
        payslipId: line.id,
        field: 'employee',
        before: '—',
        after: e.fullName,
      })
      return detail(run, lines)
    },

    async markPayrollRunPaid(runId, input: MarkHrPayrollPaidInput) {
      await delay()
      const run = requireRun(runId)
      if (run.status !== 'VALIDATED' && run.status !== 'PAID') {
        throw new Error('Validate first')
      }
      const lines = requireLines(runId)
      const targetIds = input.payslipIds?.length
        ? new Set(input.payslipIds)
        : null
      const next = lines.map((l) => {
        if (l.excluded) return l
        if (targetIds && !targetIds.has(l.id)) return l
        if (input.paymentMode && l.paymentMode !== input.paymentMode) return l
        if (l.paymentMode === 'TRANSFER') {
          const emp = employees.find((e) => e.id === l.employeeId)
          if (!emp?.iban) {
            throw new Error(`RIB manquant pour ${l.employeeName}`)
          }
        }
        if (l.paymentMode === 'CHEQUE' && !input.chequeNumber && !l.chequeNumber) {
          throw new Error(`N° de chèque requis pour ${l.employeeName}`)
        }
        return {
          ...l,
          status: 'PAID' as const,
          paidAt: input.paidAt,
          paidByName: 'Sara Ben Ali',
          chequeNumber:
            l.paymentMode === 'CHEQUE' ? input.chequeNumber ?? l.chequeNumber : l.chequeNumber,
        }
      })
      linesByRun.set(runId, next)
      const allPaid = next.every((l) => l.excluded || l.status === 'PAID')
      const before = run.status
      run.status = allPaid ? 'PAID' : 'VALIDATED'
      if (allPaid) {
        run.paidAt = input.paidAt
        run.paymentMode = input.paymentMode ?? run.paymentMode
      }
      run.updatedAt = new Date().toISOString()
      pushActivity(runId, {
        payslipId: input.payslipIds?.[0] ?? null,
        field: 'paid',
        before,
        after: allPaid ? 'PAID' : 'PARTIAL',
      })
      return detail(run, next)
    },

    async listAdvances() {
      await delay()
      return advances.map((a) => ({
        ...a,
        employeeName: empName(a.employeeId),
        schedule: a.schedule.map((s) => ({ ...s })),
      }))
    },

    async decideAdvance(advanceId, status) {
      await delay()
      const row = advances.find((a) => a.id === advanceId)
      if (!row) throw new Error('Advance not found')
      if (row.status !== 'PENDING') throw new Error('Already decided')
      row.status = status === 'APPROVED' ? 'ACTIVE' : 'REJECTED'
      row.approvedAt = status === 'APPROVED' ? new Date().toISOString() : null
      if (status === 'APPROVED' && row.schedule.length === 0) {
        row.schedule = [
          {
            month: new Date().toISOString().slice(0, 7),
            amountMillimes: row.monthlyRepayMillimes,
            paid: false,
          },
        ]
      }
      return {
        ...row,
        employeeName: empName(row.employeeId),
        schedule: row.schedule.map((s) => ({ ...s })),
      }
    },
  }
}
