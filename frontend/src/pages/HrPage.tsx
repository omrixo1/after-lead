import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  History,
  Loader2,
  MoreHorizontal,
  Pencil,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useOutletContext } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import type { AppLayoutOutletContext } from '@/components/layout/AppLayout'
import { HrPerformancePanel } from '@/components/hr/HrPerformancePanel'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { SkeletonTable, SkeletonText } from '@/components/ui/Skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { StoreConnectionCallout } from '@/components/ui/store-connection-callout'
import { ApiError } from '@/lib/api'
import { listAuditLogs } from '@/lib/audit-api'
import { auditDescriptionDisplay, auditHttpMethodFriendlyLabel } from '@/lib/audit-display'
import {
  academyCard,
  academyPrimarySolidButtonClass,
  academyPrimaryToolbarButtonClass,
  academySuccessBgSoft,
} from '@/lib/academy-ui'
import {
  createHrTask,
  listHrTasks,
} from '@/lib/hr-tasks-api'
import { createHrTaskRule, listHrTaskRules, updateHrTaskRule, type HrTaskEventType } from '@/lib/hr-earnings-api'
import { formatSalaryTnd, HR_TASK_EVENT_OPTIONS } from '@/lib/hr-earnings-display'
import { listHrTenants } from '@/lib/hr-portal-api'
import {
  createRole,
  listRoles,
} from '@/lib/roles-api'
import { listShopifyStores, type ShopifyStore } from '@/lib/shopify-api'
import { queryKeys } from '@/lib/query-keys'
import { createAdmin, deleteAdmin, listAdmins, updateAdmin, type AdminUserRow } from '@/lib/users-api'
import { navSections } from '@/config/navigation'
import { useFulfillmentNavigation } from '@/context/fulfillment-navigation-context'
import { cn } from '@/lib/utils'

const TN_PREFIX = '+216'

function formatTnNationalForSave(digits: string): string | undefined {
  const d = digits.replace(/\D/g, '')
  if (!d) return undefined
  return `${TN_PREFIX}${d}`
}

/** Extrait les chiffres nationaux tunisiens à partir d’une valeur stockée (+216… ou ancien format). */
function tnNationalFromStored(phone: string | undefined): string {
  if (!phone) return ''
  let d = phone.replace(/\D/g, '')
  if (d.startsWith('216')) d = d.slice(3)
  return d.slice(0, 8)
}

function formatCreated(iso: string) {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

function parseSalaryTndInput(raw: string): number | undefined {
  const t = raw
    .replace(/\s/g, '')
    .replace(/[^\d,.-]/g, '')
    .replace(',', '.')
  if (t === '') return undefined
  const n = Number(t)
  if (!Number.isFinite(n) || n < 0) return undefined
  return Math.round(n * 1000) / 1000
}

type SalaryPaymentType = 'monthly' | 'weekly' | 'per_task'
type StaffKind = 'employee' | 'driver'

const SALARY_PAYMENT_OPTIONS: { value: SalaryPaymentType; label: string }[] = [
  { value: 'monthly', label: 'Par mois' },
  { value: 'weekly', label: 'Par semaine' },
]

const TASK_SALARY_PAYMENT_OPTIONS: { value: SalaryPaymentType; label: string }[] = [
  ...SALARY_PAYMENT_OPTIONS,
  { value: 'per_task', label: 'À la tâche' },
]

const MODULE_ACCESS_OPTIONS = navSections.map((section) => ({
  label: section.label,
  items: section.items.map((item) => ({ href: item.href, title: item.title })),
}))

function defaultModuleAccessForJob(title: string): string[] {
  if (isDriverJobTitle(title)) return ['/delivery']
  if (isConfirmationJobTitle(title)) return ['/cod-confirmations']
  return ['/dashboard']
}

function defaultTaskNameForJob(title: string): string {
  if (isDriverJobTitle(title)) return 'Commande livrée'
  if (isConfirmationJobTitle(title)) return 'Commande confirmée'
  return ''
}

const JOB_PRESET_GROUPS: Array<{ category: string; jobs: string[] }> = [
  {
    category: 'Direction & Management',
    jobs: [
      'Directeur e-commerce',
      'Responsable e-commerce',
      'Chef de projet e-commerce',
      'Responsable opérations e-commerce',
      'COO e-commerce',
      'Responsable marketplace',
      'Responsable acquisition',
    ],
  },
  {
    category: 'Marketing & Acquisition',
    jobs: [
      'Media Buyer',
      'Traffic Manager',
      'Responsable Facebook Ads',
      'Responsable Google Ads',
      'Community Manager',
      'Social Media Manager',
      'Influence Manager',
      'Responsable CRM',
      'Copywriter',
      'Rédacteur web',
      'Spécialiste SEO',
      'Spécialiste SEA',
      'Growth Hacker',
      'Content Manager',
      'Brand Manager',
    ],
  },
  {
    category: 'Site Web & Tech',
    jobs: ['Webmaster', 'Data Analyst'],
  },
  {
    category: 'Catalogue & Produits',
    jobs: [
      'Gestionnaire catalogue',
      'Intégrateur produits',
      'Responsable fiches produits',
      'Photographe produit',
      'Monteur vidéo produit',
      'Graphiste',
      'Responsable pricing',
      'Acheteur e-commerce',
      'Category Manager',
      'E-merchandiser',
    ],
  },
  {
    category: 'Service Client & Vente',
    jobs: [
      'Agent confirmation',
      'Agent SAV',
      'Conseiller clientèle',
      'Agent chat support',
      'Responsable relation client',
      'Commercial e-commerce',
      'Account Manager',
    ],
  },
  {
    category: 'Commandes & Fulfillment',
    jobs: [
      'Préparateur de commandes',
      'Emballeur',
      'Responsable logistique',
      'Gestionnaire stock',
      'Magasinier',
      'Coordinateur livraison',
      'Responsable fulfillment',
      'Agent expédition',
      'Gestionnaire retours',
      'Responsable entrepôt',
      'Supply Chain Manager',
    ],
  },
  {
    category: 'Livraison',
    jobs: [
      'Livreur',
      'Chauffeur-livreur',
      'Dispatcher',
      'Coordinateur tournées',
      'Responsable flotte',
      'Agent suivi livraison',
    ],
  },
  {
    category: 'Finance & Administration',
    jobs: [
      'Comptable e-commerce',
      'Contrôleur de gestion',
      'Responsable facturation',
      'Gestionnaire paiements',
      'Responsable fraude',
      'Juriste e-commerce',
    ],
  },
  {
    category: 'Marketplace & Dropshipping',
    jobs: [
      'Gestionnaire marketplace',
      'Dropshipping Manager',
      'Responsable sourcing fournisseur',
      'Approvisionneur',
    ],
  },
  {
    category: 'Data & Optimisation',
    jobs: [
      'CRO Specialist',
      'Analyste performance',
      'BI Analyst',
      'Responsable KPI',
      'Analyste ventes',
    ],
  },
]

function salaryAmountLabel(t: SalaryPaymentType): string {
  switch (t) {
    case 'weekly':
      return 'Montant hebdomadaire (TND)'
    case 'per_task':
      return 'Montant par tâche (TND)'
    default:
      return 'Montant mensuel (TND)'
  }
}

function formatRemunerationCell(row: { salaryTnd?: number; salaryPaymentType?: SalaryPaymentType }): string {
  const t = row.salaryPaymentType ?? 'monthly'
  if (t === 'per_task') return 'À la tâche'
  if (row.salaryTnd == null || !Number.isFinite(row.salaryTnd)) return '—'
  const base = formatSalaryTnd(row.salaryTnd)
  if (t === 'weekly') return `${base} / sem.`
  return `${base} / mois`
}

function isDriverRole(role: { slug: string; name: string }): boolean {
  return /livreur|delivery|driver|coursier/i.test(`${role.slug} ${role.name}`)
}

function isDriverJobTitle(title: string): boolean {
  return /livreur|chauffeur-livreur|dispatcher|tournées|flotte|suivi livraison/i.test(title)
}

function isConfirmationJobTitle(title: string): boolean {
  return /agent confirmation|confirmateur|confirmation/i.test(title)
}

function isTaskPayEligibleJobTitle(title: string): boolean {
  return isDriverJobTitle(title) || isConfirmationJobTitle(title)
}

function normalizeJobTitle(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
}

const historyDtf = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' })

function auditMethodBadgeClass(method: string) {
  if (method === 'POST') return academySuccessBgSoft
  if (method === 'PATCH' || method === 'PUT')
    return 'bg-amber-100 text-amber-950 dark:bg-amber-950/35 dark:text-amber-100'
  if (method === 'DELETE') return 'bg-rose-100 text-rose-900 dark:bg-rose-950/35 dark:text-rose-100'
  return 'bg-slate-100 text-slate-700 dark:bg-muted dark:text-muted-foreground'
}

export function HrPage() {
  const { user, token } = useAuth()
  const { setPageHeaderEnd } = useOutletContext<AppLayoutOutletContext>()
  const { isReady: fulfillmentNavReady, hasConnectedStore } = useFulfillmentNavigation()
  const queryClient = useQueryClient()
  const modalId = useId()
  const [hrMainTab, setHrMainTab] = useState<'performance' | 'staff'>('staff')

  const [modalOpen, setModalOpen] = useState(false)

  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  /** Chiffres locaux uniquement (sans +216, préfixe affiché à gauche). */
  const [phoneNational, setPhoneNational] = useState('')
  const [salaryDraft, setSalaryDraft] = useState('')
  const [salaryPaymentType, setSalaryPaymentType] = useState<SalaryPaymentType>('monthly')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  /** Création uniquement : si false, pas de champ mot de passe / compte sans connexion ERP. */
  const [dashboardAccess, setDashboardAccess] = useState(true)
  const [staffKind, setStaffKind] = useState<StaffKind>('employee')
  const [staffJobTitle, setStaffJobTitle] = useState('')
  const [staffJobSearch, setStaffJobSearch] = useState('')
  /** Un seul poste par employé (liste déroulante). */
  const [selectedRoleId, setSelectedRoleId] = useState('')
  const [employeeRuleTaskName, setEmployeeRuleTaskName] = useState('')
  const [employeeRuleEventType, setEmployeeRuleEventType] = useState<HrTaskEventType>('ORDER_CONFIRMED')
  const [employeeRulePriceDraft, setEmployeeRulePriceDraft] = useState('')
  const [selectedModuleAccess, setSelectedModuleAccess] = useState<string[]>(['/dashboard'])
  const [shopifyStoreIdsSelected, setShopifyStoreIdsSelected] = useState<string[]>([])
  const [shopOptions, setShopOptions] = useState<ShopifyStore[]>([])
  const [shopsLoading, setShopsLoading] = useState(false)
  const [creating, setCreating] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  /** En édition : id de l’employé (non super admin) ; null en création. */
  const [editingAdminId, setEditingAdminId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<AdminUserRow | null>(null)
  const [deleteConfirmText, setDeleteConfirmText] = useState('')
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const [historyTarget, setHistoryTarget] = useState<AdminUserRow | null>(null)

  const tenantsBootstrapQ = useQuery({
    queryKey: ['hr', 'tenants'],
    queryFn: () => listHrTenants(token!),
    enabled: Boolean(token && user?.isSuperAdmin && !user?.tenantId),
  })
  const [hrTenantOverride, setHrTenantOverride] = useState<string | undefined>(undefined)

  useEffect(() => {
    if (user?.tenantId) {
      setHrTenantOverride(undefined)
      return
    }
    const rows = tenantsBootstrapQ.data
    if (rows?.length && !hrTenantOverride) {
      setHrTenantOverride(rows[0].id)
    }
  }, [user?.tenantId, tenantsBootstrapQ.data, hrTenantOverride])

  const hrTenantId = user?.tenantId ?? hrTenantOverride

  const adminsQuery = useQuery({
    queryKey: queryKeys.hrAdmins(),
    queryFn: () => listAdmins(token!),
    enabled: Boolean(token && user?.isSuperAdmin),
  })

  const rolesQuery = useQuery({
    queryKey: [...queryKeys.hrRoles(), hrTenantId ?? ''],
    queryFn: () => listRoles(token!, { tenantId: hrTenantId }),
    enabled: Boolean(token && user?.isSuperAdmin && hrTenantId),
  })

  const tasksQuery = useQuery({
    queryKey: [...queryKeys.hrTasks(), hrTenantId ?? ''],
    queryFn: () => listHrTasks(token!, { tenantId: hrTenantId }),
    enabled: Boolean(token && user?.isSuperAdmin && hrTenantId),
  })

  const taskRulesQuery = useQuery({
    queryKey: ['hr', 'task-rules', hrTenantId ?? ''],
    queryFn: () => listHrTaskRules(token!, { tenantId: hrTenantId }),
    enabled: Boolean(token && user?.isSuperAdmin && hrTenantId),
  })

  const historyAuditQuery = useQuery({
    queryKey: queryKeys.hrUserAudit(historyTarget?.id ?? ''),
    queryFn: () => listAuditLogs(token!, { limit: 100, userId: historyTarget!.id }),
    enabled: Boolean(token && historyTarget),
  })

  const admins = adminsQuery.data ?? []
  const loading = adminsQuery.isPending
  const listError = adminsQuery.error
    ? adminsQuery.error instanceof ApiError
      ? adminsQuery.error.message
      : 'Impossible de charger les employés'
    : null

  const roles = rolesQuery.data ?? []
  const hrTasks = tasksQuery.data ?? []
  const taskRules = taskRulesQuery.data ?? []
  const driverRoles = useMemo(() => roles.filter(isDriverRole), [roles])
  const taskPayEligible = isTaskPayEligibleJobTitle(staffJobTitle)
  const salaryPaymentOptions = taskPayEligible ? TASK_SALARY_PAYMENT_OPTIONS : SALARY_PAYMENT_OPTIONS
  const filteredJobGroups = useMemo(() => {
    const q = normalizeJobTitle(staffJobSearch)
    if (!q) return JOB_PRESET_GROUPS
    return JOB_PRESET_GROUPS.map((group) => ({
      ...group,
      jobs: group.jobs.filter((job) => normalizeJobTitle(`${group.category} ${job}`).includes(q)),
    })).filter((group) => group.jobs.length > 0)
  }, [staffJobSearch])

  const historyRows = historyAuditQuery.data?.items ?? []
  const historyLoading = historyAuditQuery.isPending && Boolean(historyTarget)
  const historyError = historyAuditQuery.error
    ? historyAuditQuery.error instanceof ApiError
      ? historyAuditQuery.error.message
      : 'Chargement de l’historique impossible.'
    : null

  function openHistoryModal(row: AdminUserRow) {
    setHistoryTarget(row)
  }

  function closeHistoryModal() {
    setHistoryTarget(null)
  }

  function selectJobTitle(title: string) {
    setStaffJobTitle(title)
    const nextKind: StaffKind = isDriverJobTitle(title) ? 'driver' : 'employee'
    setStaffKind(nextKind)
    setFormError(null)
    if (isDriverJobTitle(title)) {
      setEmployeeRuleEventType('ORDER_DELIVERED')
      setSelectedModuleAccess((prev) => (prev.length === 0 || prev.includes('/dashboard') ? ['/delivery'] : prev))
      setEmployeeRuleTaskName((prev) => prev.trim() || defaultTaskNameForJob(title))
    } else if (isConfirmationJobTitle(title)) {
      setEmployeeRuleEventType('ORDER_CONFIRMED')
      setSelectedModuleAccess((prev) =>
        prev.length === 0 || prev.includes('/dashboard') ? ['/cod-confirmations'] : prev,
      )
      setEmployeeRuleTaskName((prev) => prev.trim() || defaultTaskNameForJob(title))
    } else {
      setSelectedModuleAccess((prev) => (prev.length === 0 ? defaultModuleAccessForJob(title) : prev))
    }
    if (!isTaskPayEligibleJobTitle(title) && salaryPaymentType === 'per_task') {
      setSalaryPaymentType('monthly')
      setEmployeeRuleTaskName('')
      setEmployeeRulePriceDraft('')
    }

    const normalized = normalizeJobTitle(title)
    const matchingRole = roles.find((role) => normalizeJobTitle(role.name) === normalized)
    if (matchingRole) {
      setSelectedRoleId(matchingRole.id)
      return
    }
    if (driverRoles.some((role) => role.id === selectedRoleId)) {
      setSelectedRoleId('')
    }
  }

  async function ensureRoleForForm(): Promise<string> {
    if (selectedRoleId) return selectedRoleId
    const title = staffJobTitle.trim()
    if (!token || !title) return ''
    const existing = roles.find((role) => normalizeJobTitle(role.name) === normalizeJobTitle(title))
    if (existing) return existing.id
    const created = await createRole(token, { name: title })
    await queryClient.invalidateQueries({ queryKey: queryKeys.hrRoles() })
    void rolesQuery.refetch()
    return created.id
  }

  async function saveEmployeeTaskRule(roleId: string) {
    if (!token || !roleId || salaryPaymentType !== 'per_task' || !hrTenantId) return
    const hasDraft = employeeRuleTaskName.trim() || employeeRulePriceDraft.trim()
    if (!hasDraft) return

    const price = parseSalaryTndInput(employeeRulePriceDraft)
    if (!employeeRuleTaskName.trim()) {
      throw new Error('Indiquez le nom de la tâche payée.')
    }
    if (price === undefined) {
      throw new Error('Indiquez un prix valide pour la tâche (ex. 2.5 ou 2,5).')
    }
    const existingTask = hrTasks.find((task) => normalizeJobTitle(task.name) === normalizeJobTitle(employeeRuleTaskName))
    const task =
      existingTask ?? (await createHrTask(token, { name: employeeRuleTaskName.trim(), priceTnd: price }, { tenantId: hrTenantId }))
    if (!existingTask) {
      await queryClient.invalidateQueries({ queryKey: queryKeys.hrTasks() })
      void tasksQuery.refetch()
    }

    const existing = taskRules.find(
      (rule) =>
        rule.roleId === roleId &&
        rule.hrTaskId === task.id &&
        rule.eventType === employeeRuleEventType,
    )
    if (existing) {
      await updateHrTaskRule(token, existing.id, { priceTnd: price, isActive: true })
      return
    }
    await createHrTaskRule(
      token,
      {
        roleId,
        hrTaskId: task.id,
        eventType: employeeRuleEventType,
        priceTnd: price,
      },
      { tenantId: hrTenantId },
    )
  }

  const loadShopOptions = useCallback(async () => {
    if (!token || !user?.isSuperAdmin) return
    setShopsLoading(true)
    try {
      const rows = await listShopifyStores(token)
      setShopOptions(rows.filter((s) => s.isActive))
    } catch {
      setShopOptions([])
    } finally {
      setShopsLoading(false)
    }
  }, [token, user?.isSuperAdmin])

  function toggleShopifyStore(storeId: string) {
    setShopifyStoreIdsSelected((prev) =>
      prev.includes(storeId) ? prev.filter((id) => id !== storeId) : [...prev, storeId],
    )
  }

  function toggleModuleAccess(href: string) {
    setSelectedModuleAccess((prev) =>
      prev.includes(href) ? prev.filter((item) => item !== href) : [...prev, href],
    )
  }

  function resetForm() {
    setEditingAdminId(null)
    setFullName('')
    setEmail('')
    setPhoneNational('')
    setSalaryDraft('')
    setSalaryPaymentType('monthly')
    setPassword('')
    setShowPw(false)
    setDashboardAccess(true)
    setStaffKind('employee')
    setStaffJobTitle('')
    setStaffJobSearch('')
    setSelectedRoleId('')
    setEmployeeRuleTaskName('')
    setEmployeeRuleEventType('ORDER_CONFIRMED')
    setEmployeeRulePriceDraft('')
    setSelectedModuleAccess(['/dashboard'])
    setShopifyStoreIdsSelected([])
    setFormError(null)
  }

  const refetchRoles = rolesQuery.refetch

  const openModal = useCallback(() => {
    resetForm()
    setModalOpen(true)
    void refetchRoles()
    void loadShopOptions()
  }, [refetchRoles, loadShopOptions])

  const openModalRef = useRef(openModal)
  openModalRef.current = openModal

  useLayoutEffect(() => {
    if (!user?.isSuperAdmin || !fulfillmentNavReady || !hasConnectedStore) {
      setPageHeaderEnd(null)
      return () => setPageHeaderEnd(null)
    }
    setPageHeaderEnd(
      <Button
        type="button"
        size="lg"
        className={cn(
          academyPrimaryToolbarButtonClass,
          'h-9 shrink-0 gap-2 px-3 text-sm leading-none',
        )}
        onClick={() => openModalRef.current()}
      >
        <UserPlus className="size-4 shrink-0" aria-hidden />
        Nouvel employé
      </Button>,
    )
    return () => setPageHeaderEnd(null)
  }, [setPageHeaderEnd, user?.isSuperAdmin, fulfillmentNavReady, hasConnectedStore])

  function openEditModal(row: AdminUserRow) {
    if (row.isSuperAdmin) return
    resetForm()
    setEditingAdminId(row.id)
    setFullName(row.fullName ?? '')
    setEmail(row.email)
    setPhoneNational(tnNationalFromStored(row.phone))
    setSalaryDraft(row.salaryTnd != null && Number.isFinite(row.salaryTnd) ? String(row.salaryTnd) : '')
    setSalaryPaymentType(
      row.salaryPaymentType === 'weekly' || row.salaryPaymentType === 'per_task'
        ? row.salaryPaymentType
        : 'monthly',
    )
    setPassword('')
    setShowPw(false)
    setStaffKind(row.roles.some(isDriverRole) ? 'driver' : 'employee')
    const rowRole = row.roles[0]
    const rowJobTitle = rowRole?.name ?? ''
    const existingRule = rowRole
      ? taskRules.find((rule) => rule.roleId === rowRole.id && rule.isActive)
      : null
    setStaffJobTitle(rowJobTitle)
    setSelectedRoleId(rowRole?.id ?? '')
    setEmployeeRuleTaskName(existingRule?.hrTask.name ?? defaultTaskNameForJob(rowJobTitle))
    setEmployeeRuleEventType(existingRule?.eventType ?? (isDriverJobTitle(rowJobTitle) ? 'ORDER_DELIVERED' : 'ORDER_CONFIRMED'))
    setEmployeeRulePriceDraft(existingRule ? String(existingRule.priceTnd) : '')
    setSelectedModuleAccess(row.moduleAccess?.length ? row.moduleAccess : defaultModuleAccessForJob(rowJobTitle))
    setShopifyStoreIdsSelected((row.assignedShopifyStores ?? []).map((s) => s.id))
    setFormError(null)
    setModalOpen(true)
    void rolesQuery.refetch()
    void loadShopOptions()
  }

  function adminLabel(row: AdminUserRow) {
    const name = row.fullName?.trim()
    if (name && name.length > 0) return name
    const username = row.email.split('@')[0]?.trim()
    return username && username.length > 0 ? username : 'compte'
  }

  function deletePhrase(row: AdminUserRow) {
    return `delete ${adminLabel(row)}`
  }

  function openDeleteModal(row: AdminUserRow) {
    if (row.isSuperAdmin) return
    setDeleteTarget(row)
    setDeleteConfirmText('')
    setDeleteError(null)
  }

  function closeDeleteModal() {
    if (deleteBusy) return
    setDeleteTarget(null)
    setDeleteConfirmText('')
    setDeleteError(null)
  }

  async function onConfirmDeleteAdmin() {
    if (!token || !deleteTarget || deleteBusy) return
    const expected = deletePhrase(deleteTarget).trim().toLowerCase()
    if (deleteConfirmText.trim().toLowerCase() !== expected) {
      setDeleteError(`Saisissez exactement: ${deletePhrase(deleteTarget)}`)
      return
    }

    setDeleteBusy(true)
    setDeleteError(null)
    try {
      await deleteAdmin(token, deleteTarget.id)
      closeDeleteModal()
      await queryClient.invalidateQueries({ queryKey: queryKeys.hrAdmins() })
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : 'Suppression impossible')
    } finally {
      setDeleteBusy(false)
    }
  }

  async function onSubmitAdmin(e: React.FormEvent) {
    e.preventDefault()
    setFormError(null)
    if (!token || !user?.isSuperAdmin) return
    if (shopifyStoreIdsSelected.length === 0) {
      setFormError('Sélectionnez au moins une boutique Shopify pour cet employé.')
      return
    }
    if (editingAdminId && password.length > 0 && password.length < 8) {
      setFormError('Le nouveau mot de passe doit contenir au moins 8 caractères.')
      return
    }
    if (!editingAdminId && dashboardAccess && password.length < 8) {
      setFormError('Le mot de passe doit contenir au moins 8 caractères lorsque l’accès au tableau de bord est activé.')
      return
    }
    if ((editingAdminId || dashboardAccess) && selectedModuleAccess.length === 0) {
      setFormError('Sélectionnez au moins un module pour cet accès au tableau de bord.')
      return
    }
    if (salaryPaymentType === 'per_task' && !taskPayEligible) {
      setFormError('La rémunération à la tâche est réservée aux agents confirmation et aux postes livraison.')
      return
    }
    if (salaryPaymentType === 'per_task') {
      const price = parseSalaryTndInput(employeeRulePriceDraft)
      if (!employeeRuleTaskName.trim()) {
        setFormError('Indiquez le nom de la tâche payée.')
        return
      }
      if (price === undefined) {
        setFormError('Indiquez un prix valide pour la tâche (ex. 2.5 ou 2,5).')
        return
      }
    }
    const roleIdFromForm = await ensureRoleForForm()
    const effectiveRoleId = roleIdFromForm
    if (!effectiveRoleId && (staffKind === 'driver' || salaryPaymentType === 'per_task')) {
      setFormError('Sélectionnez ou créez un poste avant d’ajouter une rémunération à la tâche.')
      return
    }

    let salaryForCreate: number | undefined
    let salaryForUpdate: number | null | undefined
    if (salaryPaymentType === 'per_task') {
      salaryForCreate = 0
      salaryForUpdate = 0
    } else if (editingAdminId) {
      if (salaryDraft.trim() === '') {
        salaryForUpdate = null
      } else {
        const p = parseSalaryTndInput(salaryDraft)
        if (p === undefined) {
          setFormError('Montant invalide — utilisez un nombre en TND (ex. 2500 ou 2500,5).')
          return
        }
        salaryForUpdate = p
      }
    } else if (salaryDraft.trim() !== '') {
      const p = parseSalaryTndInput(salaryDraft)
      if (p === undefined) {
        setFormError('Montant invalide — utilisez un nombre en TND (ex. 2500 ou 2500,5).')
        return
      }
      salaryForCreate = p
    }

    setCreating(true)
    try {
      const nationalDigits = phoneNational.replace(/\D/g, '')
      const phoneForCreate = nationalDigits.length ? formatTnNationalForSave(phoneNational) : undefined
      if (editingAdminId) {
        await updateAdmin(token, editingAdminId, {
          email: email.trim(),
          fullName: fullName.trim() || undefined,
          phone: nationalDigits.length === 0 ? '' : formatTnNationalForSave(phoneNational) ?? '',
          salaryTnd: salaryForUpdate,
          salaryPaymentType: salaryForUpdate === null ? null : salaryPaymentType,
          roleIds: effectiveRoleId ? [effectiveRoleId] : [],
          moduleAccess: selectedModuleAccess,
          shopifyStoreIds: shopifyStoreIdsSelected,
          ...(password.trim() ? { password: password.trim() } : {}),
        })
      } else {
        await createAdmin(token, {
          email: email.trim(),
          ...(dashboardAccess
            ? { password: password.trim() }
            : { dashboardAccess: false }),
          fullName: fullName.trim() || undefined,
          phone: phoneForCreate,
          ...(salaryForCreate !== undefined
            ? { salaryTnd: salaryForCreate, salaryPaymentType }
            : {}),
          roleIds: effectiveRoleId ? [effectiveRoleId] : undefined,
          moduleAccess: dashboardAccess ? selectedModuleAccess : [],
          shopifyStoreIds: shopifyStoreIdsSelected,
        })
      }
      await saveEmployeeTaskRule(effectiveRoleId)
      setModalOpen(false)
      resetForm()
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.hrAdmins() }),
        taskRulesQuery.refetch(),
        queryClient.invalidateQueries({ queryKey: ['hr', 'task-earnings'] }),
      ])
    } catch (err) {
      setFormError(
        err instanceof ApiError
          ? err.message
          : editingAdminId
            ? 'Enregistrement impossible'
            : 'Création impossible',
      )
    } finally {
      setCreating(false)
    }
  }

  if (!user?.isSuperAdmin) {
    return (
      <article className={cn(academyCard, 'max-w-xl p-8')}>
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="flex size-14 items-center justify-center rounded-lg bg-[#E5E7EB] dark:bg-muted">
            <Users className="size-7 text-[#6B7280]" aria-hidden />
          </div>
          <div className="space-y-2">
            <h2 className="text-lg font-semibold text-[#1F2937] dark:text-foreground">
              Accès réservé
            </h2>
            <p className="text-sm leading-relaxed text-[#6B7280] dark:text-muted-foreground">
              La création et la liste des employés sont réservées aux super administrateurs.
              Contactez un super admin pour obtenir un compte ou des droits supplémentaires.
            </p>
          </div>
        </div>
      </article>
    )
  }

  if (!fulfillmentNavReady) {
    return (
      <div className="space-y-6">
        <Card className="rounded-lg border-0 bg-card shadow-sm ring-1 ring-black/[0.04] dark:ring-white/10">
          <CardContent className="px-6 py-10">
            <div className="mx-auto flex max-w-2xl items-center justify-center py-6">
              <Loader2 className="size-7 animate-spin text-[#1F2937] dark:text-primary" aria-hidden />
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (!hasConnectedStore) {
    return (
      <div className="space-y-6">
        <StoreConnectionCallout />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/80 p-1 dark:border-border dark:bg-muted/20">
        <button
          type="button"
          onClick={() => setHrMainTab('staff')}
          className={cn(
            'rounded-lg px-4 py-2 text-sm font-medium transition-colors',
            hrMainTab === 'staff'
              ? 'bg-white text-[#1F2937] shadow-sm dark:bg-card dark:text-foreground'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          Employés
        </button>
        <button
          type="button"
          onClick={() => setHrMainTab('performance')}
          className={cn(
            'rounded-lg px-4 py-2 text-sm font-medium transition-colors',
            hrMainTab === 'performance'
              ? 'bg-white text-[#1F2937] shadow-sm dark:bg-card dark:text-foreground'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          Vue d&apos;ensemble
        </button>
      </div>

      {!user?.tenantId && user?.isSuperAdmin ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#E5E7EB] bg-white px-4 py-3 text-sm dark:border-border dark:bg-card">
          <span className="font-medium text-[#1F2937] dark:text-foreground">Organisation ERP</span>
          {tenantsBootstrapQ.isPending ? (
            <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />
          ) : (
            <select
              className="h-9 max-w-xs rounded-lg border border-input bg-background px-2 text-sm"
              value={hrTenantOverride ?? ''}
              onChange={(e) => setHrTenantOverride(e.target.value || undefined)}
            >
              {(tenantsBootstrapQ.data ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          {!hrTenantId && !tenantsBootstrapQ.isPending && (tenantsBootstrapQ.data?.length ?? 0) === 0 ? (
            <span className="text-xs text-destructive">
              Aucune organisation en base — créez un tenant avant d&apos;utiliser le module RH.
            </span>
          ) : null}
        </div>
      ) : null}

      {hrMainTab === 'performance' ? <HrPerformancePanel tenantId={hrTenantId} /> : null}

      {hrMainTab === 'staff' ? (
        <>
      {modalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
          role="presentation"
        >
          <button
            type="button"
            className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
            aria-label="Fermer la fenêtre"
            onClick={() => !creating && setModalOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${modalId}-title`}
            className="relative z-10 flex max-h-[min(90vh,720px)] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
              <div>
                <h2 id={`${modalId}-title`} className="text-lg font-semibold text-[#1F2937] dark:text-foreground">
                  {editingAdminId ? 'Modifier l’employé' : 'Nouvel employé'}
                </h2>
              </div>
              <button
                type="button"
                className="rounded-lg p-2 text-[#6B7280] hover:bg-[#f4f7f6] dark:hover:bg-muted"
                onClick={() => !creating && setModalOpen(false)}
                aria-label="Fermer"
                disabled={creating}
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <form onSubmit={onSubmitAdmin} className="flex min-h-0 flex-1 flex-col overflow-y-auto">
              <div className="space-y-4 px-5 py-4">
                <div className="space-y-2">
                  <label
                    htmlFor={`${modalId}-staff-kind`}
                    className="text-sm font-medium text-[#1F2937] dark:text-foreground"
                  >
                    Poste
                  </label>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        id={`${modalId}-staff-kind`}
                        type="button"
                        variant="outline"
                        disabled={creating}
                        className="h-11 w-full justify-between rounded-lg border-[#E5E7EB] bg-white px-3 text-left text-sm font-normal text-[#1F2937] shadow-sm dark:border-input dark:bg-input/30 dark:text-foreground"
                      >
                        <span className={cn('truncate', !staffJobTitle && 'text-[#9CA3AF] dark:text-muted-foreground')}>
                          {staffJobTitle || '— Sélectionner un poste —'}
                        </span>
                        <ChevronDown className="size-4 shrink-0 text-[#6B7280]" aria-hidden />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="max-h-[360px] p-2">
                      <div className="sticky top-0 z-10 bg-popover pb-2">
                        <div className="relative">
                          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#9CA3AF]" aria-hidden />
                          <Input
                            value={staffJobSearch}
                            onChange={(e) => setStaffJobSearch(e.target.value)}
                            onKeyDown={(e) => e.stopPropagation()}
                            className="h-9 rounded-lg pl-9"
                            placeholder="Rechercher un poste..."
                            autoComplete="off"
                          />
                        </div>
                      </div>
                      {filteredJobGroups.length === 0 ? (
                        <div className="px-2 py-6 text-center text-sm text-muted-foreground">Aucun poste trouvé.</div>
                      ) : (
                        filteredJobGroups.map((group) => (
                          <div key={group.category} className="py-1">
                            <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-[#9CA3AF]">
                              {group.category}
                            </div>
                            {group.jobs.map((job) => (
                              <DropdownMenuItem
                                key={job}
                                onSelect={() => {
                                  selectJobTitle(job)
                                  setStaffJobSearch('')
                                }}
                                className="justify-between"
                              >
                                <span className="truncate">{job}</span>
                                {staffJobTitle === job ? <Check className="size-4 text-[#1F2937]" aria-hidden /> : null}
                              </DropdownMenuItem>
                            ))}
                          </div>
                        ))
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
                <div className="space-y-2">
                  <label htmlFor={`${modalId}-name`} className="text-sm font-medium text-[#1F2937] dark:text-foreground">
                    Nom complet
                  </label>
                  <Input
                    id={`${modalId}-name`}
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    disabled={creating}
                    className="h-11 rounded-lg"
                    placeholder="Jean Dupont"
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor={`${modalId}-email`} className="text-sm font-medium text-[#1F2937] dark:text-foreground">
                    E-mail
                  </label>
                  <Input
                    id={`${modalId}-email`}
                    type="email"
                    autoComplete="off"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    disabled={creating}
                    className="h-11 rounded-lg"
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor={`${modalId}-phone`} className="text-sm font-medium text-[#1F2937] dark:text-foreground">
                    Téléphone
                  </label>
                  <div className="flex overflow-hidden rounded-lg border border-[#E5E7EB] bg-white shadow-[inset_0_0_0_1px_transparent] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 dark:border-input dark:bg-input/30">
                    <span
                      className="flex shrink-0 items-center border-r border-[#E5E7EB] bg-[#F4F7F6] px-3 text-sm font-semibold tabular-nums text-[#1F2937] dark:border-border dark:bg-muted/80 dark:text-foreground"
                      aria-hidden
                    >
                      +216
                    </span>
                    <Input
                      id={`${modalId}-phone`}
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      value={phoneNational}
                      onChange={(e) =>
                        setPhoneNational(e.target.value.replace(/\D/g, '').slice(0, 8))
                      }
                      disabled={creating}
                      className="h-11 min-w-0 flex-1 rounded-none border-0 bg-transparent px-3 shadow-none focus-visible:border-0 focus-visible:ring-0"
                      placeholder="12 345 678"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <label
                    htmlFor={`${modalId}-salary-type`}
                    className="text-sm font-medium text-[#1F2937] dark:text-foreground"
                  >
                    Type de rémunération
                  </label>
                  <select
                    id={`${modalId}-salary-type`}
                    value={salaryPaymentType}
                    onChange={(e) => setSalaryPaymentType(e.target.value as SalaryPaymentType)}
                    disabled={creating}
                    className="h-11 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm text-[#1F2937] shadow-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50 dark:border-input dark:bg-input/30 dark:text-foreground"
                  >
                    {salaryPaymentOptions.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                {salaryPaymentType !== 'per_task' ? (
                  <div className="space-y-2">
                    <label htmlFor={`${modalId}-salary`} className="text-sm font-medium text-[#1F2937] dark:text-foreground">
                      {salaryAmountLabel(salaryPaymentType)}
                    </label>
                    <Input
                      id={`${modalId}-salary`}
                      inputMode="decimal"
                      autoComplete="off"
                      value={salaryDraft}
                      onChange={(e) => setSalaryDraft(e.target.value)}
                      disabled={creating}
                      className="h-11 rounded-lg"
                      placeholder="ex. 2500 ou 2500,5"
                    />
                  </div>
                ) : null}
                {salaryPaymentType === 'per_task' ? (
                  <div className="space-y-3 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA]/80 p-3 dark:border-border dark:bg-muted/20">
                    <div>
                      <p className="text-sm font-medium text-[#1F2937] dark:text-foreground">Tâche payée</p>
                      <p className="mt-0.5 text-xs text-[#6B7280] dark:text-muted-foreground">
                        Cette règle s’applique au poste de cet employé.
                      </p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label
                          htmlFor={`${modalId}-employee-task-event`}
                          className="text-xs font-medium text-[#6B7280] dark:text-muted-foreground"
                        >
                          Événement
                        </label>
                        <select
                          id={`${modalId}-employee-task-event`}
                          value={employeeRuleEventType}
                          onChange={(e) => setEmployeeRuleEventType(e.target.value as HrTaskEventType)}
                          disabled={creating}
                          className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm text-[#1F2937] shadow-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50 dark:border-input dark:bg-input/30 dark:text-foreground"
                        >
                          {HR_TASK_EVENT_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <label
                          htmlFor={`${modalId}-employee-task`}
                          className="text-xs font-medium text-[#6B7280] dark:text-muted-foreground"
                        >
                          Tâche
                        </label>
                        <Input
                          id={`${modalId}-employee-task`}
                          value={employeeRuleTaskName}
                          onChange={(e) => {
                            const name = e.target.value
                            setEmployeeRuleTaskName(name)
                            const task = hrTasks.find((row) => normalizeJobTitle(row.name) === normalizeJobTitle(name))
                            if (task) setEmployeeRulePriceDraft(String(task.priceTnd))
                          }}
                          list={`${modalId}-employee-task-options`}
                          autoComplete="off"
                          disabled={creating}
                          className="h-10 rounded-lg"
                          placeholder="Ex. Livraison Tunis Sud"
                        />
                        <datalist id={`${modalId}-employee-task-options`}>
                          {hrTasks.map((task) => (
                            <option key={task.id} value={task.name} />
                          ))}
                        </datalist>
                      </div>
                      <div className="space-y-1.5 sm:col-span-2">
                        <label
                          htmlFor={`${modalId}-employee-task-price`}
                          className="text-xs font-medium text-[#6B7280] dark:text-muted-foreground"
                        >
                          Prix par tâche (TND)
                        </label>
                        <Input
                          id={`${modalId}-employee-task-price`}
                          value={employeeRulePriceDraft}
                          onChange={(e) => setEmployeeRulePriceDraft(e.target.value)}
                          inputMode="decimal"
                          autoComplete="off"
                          disabled={creating}
                          className="h-10 rounded-lg"
                          placeholder="ex. 2.5"
                        />
                      </div>
                    </div>
                  </div>
                ) : null}
                {!editingAdminId ? (
                  <div className="space-y-2">
                    <div className="flex items-start gap-3">
                      <input
                        id={`${modalId}-dashboard-access`}
                        type="checkbox"
                        checked={dashboardAccess}
                        onChange={(e) => {
                          setDashboardAccess(e.target.checked)
                          if (!e.target.checked) {
                            setPassword('')
                            setShowPw(false)
                          }
                        }}
                        disabled={creating}
                        className="mt-1 size-4 rounded border-[#E5E7EB] text-[#1F2937] focus:ring-[#26A69A]/40 dark:border-border"
                      />
                      <label
                        htmlFor={`${modalId}-dashboard-access`}
                        className="cursor-pointer text-sm font-medium leading-snug text-[#1F2937] dark:text-foreground"
                      >
                        Accès au tableau de bord
                      </label>
                    </div>
                  </div>
                ) : null}
                {(editingAdminId || dashboardAccess) ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-sm font-medium text-[#1F2937] dark:text-foreground">
                        Accès modules
                      </p>
                      <span className="text-xs text-[#6B7280] dark:text-muted-foreground">
                        {selectedModuleAccess.length} sélectionné{selectedModuleAccess.length > 1 ? 's' : ''}
                      </span>
                    </div>
                    <div className="max-h-48 space-y-3 overflow-y-auto rounded-lg border border-[#E5E7EB] p-3 dark:border-border">
                      {MODULE_ACCESS_OPTIONS.map((section) => (
                        <div key={section.label} className="space-y-2">
                          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#9CA3AF] dark:text-muted-foreground">
                            {section.label}
                          </p>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {section.items.map((item) => (
                              <label
                                key={item.href}
                                htmlFor={`${modalId}-module-${item.href.replace(/\W/g, '-')}`}
                                className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-sm text-[#1F2937] hover:bg-[#F3F4F6] dark:text-foreground dark:hover:bg-muted"
                              >
                                <input
                                  id={`${modalId}-module-${item.href.replace(/\W/g, '-')}`}
                                  type="checkbox"
                                  checked={selectedModuleAccess.includes(item.href)}
                                  onChange={() => toggleModuleAccess(item.href)}
                                  disabled={creating}
                                  className="mt-0.5 size-4 rounded border-[#E5E7EB] text-[#1F2937] focus:ring-[#26A69A]/40 dark:border-border"
                                />
                                <span>{item.title}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                    <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
                      Ces modules contrôlent la sidebar et redirigent l’employé vers sa première page autorisée.
                    </p>
                  </div>
                ) : null}
                {(editingAdminId || dashboardAccess) ? (
                  <div className="space-y-2">
                    <label htmlFor={`${modalId}-pw`} className="text-sm font-medium text-[#1F2937] dark:text-foreground">
                      {editingAdminId ? 'Nouveau mot de passe (optionnel)' : 'Mot de passe initial'}
                    </label>
                    <div className="relative">
                      <Input
                        id={`${modalId}-pw`}
                        type={showPw ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required={Boolean(!editingAdminId && dashboardAccess)}
                        minLength={editingAdminId ? undefined : dashboardAccess ? 8 : undefined}
                        disabled={creating}
                        className="h-11 rounded-lg pr-10"
                        placeholder={editingAdminId ? 'Laisser vide pour ne pas changer' : undefined}
                      />
                      <button
                        type="button"
                        className="absolute right-1 top-1/2 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-[#6B7280] hover:bg-[#f4f7f6] dark:hover:bg-muted"
                        onClick={() => setShowPw((v) => !v)}
                        aria-label={showPw ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                        aria-pressed={showPw}
                        disabled={creating}
                      >
                        {showPw ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                      </button>
                    </div>
                  </div>
                ) : null}
                <div className="space-y-2">
                  <p className="text-sm font-medium text-[#1F2937] dark:text-foreground">Boutiques Shopify</p>
                  {shopsLoading ? (
                    <SkeletonText lines={2} className="py-2" />
                  ) : shopOptions.length === 0 ? (
                    <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
                      Aucune boutique connectée — ajoutez-en depuis Paramètres avant de créer un employé.
                    </p>
                  ) : (
                    <ul className="max-h-40 space-y-2 overflow-y-auto rounded-lg border border-[#E5E7EB] p-3 dark:border-border">
                      {shopOptions.map((s) => (
                        <li key={s.id} className="flex items-start gap-3">
                          <input
                            id={`${modalId}-shop-${s.id}`}
                            type="checkbox"
                            checked={shopifyStoreIdsSelected.includes(s.id)}
                            onChange={() => toggleShopifyStore(s.id)}
                            disabled={creating}
                            className="mt-1 size-4 rounded border-[#E5E7EB] text-[#1F2937] focus:ring-[#26A69A]/40 dark:border-border"
                          />
                          <label
                            htmlFor={`${modalId}-shop-${s.id}`}
                            className="cursor-pointer text-sm leading-snug"
                          >
                            <span className="font-medium text-[#1F2937] dark:text-foreground">
                              {s.storeName?.trim() || s.shopDomain}
                            </span>
                            {s.storeName?.trim() ? (
                              <span className="mt-0.5 block font-mono text-xs text-[#6B7280] dark:text-muted-foreground">
                                {s.shopDomain}
                              </span>
                            ) : null}
                          </label>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {formError ? (
                  <p className="text-sm text-destructive" role="alert">
                    {formError}
                  </p>
                ) : null}
              </div>
              <div className="mt-auto flex flex-wrap justify-end gap-2 border-t border-[#E5E7EB] bg-[#FAFAFA] px-5 py-4 dark:border-border dark:bg-muted/30">
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-lg"
                  disabled={creating}
                  onClick={() => setModalOpen(false)}
                >
                  Annuler
                </Button>
                <Button
                  type="submit"
                  className={cn(academyPrimarySolidButtonClass)}
                  disabled={creating}
                >
                  {creating ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                      {editingAdminId ? 'Enregistrement…' : 'Création…'}
                    </>
                  ) : editingAdminId ? (
                    <>
                      <Pencil className="size-4" aria-hidden />
                      Enregistrer
                    </>
                  ) : (
                    <>
                      <UserPlus className="size-4" aria-hidden />
                      Créer l’employé
                    </>
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {deleteTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
          role="presentation"
        >
          <button
            type="button"
            className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
            aria-label="Fermer la fenêtre"
            onClick={closeDeleteModal}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${modalId}-delete-title`}
            className="relative z-10 w-full max-w-md rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card"
          >
            <div className="border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
              <h2 id={`${modalId}-delete-title`} className="text-lg font-semibold text-[#1F2937] dark:text-foreground">
                Supprimer cet employé
              </h2>
              <p className="mt-1 text-sm text-[#6B7280] dark:text-muted-foreground">
                Cette action retire l’accès ERP pour <strong>{adminLabel(deleteTarget)}</strong>.
              </p>
            </div>
            <div className="space-y-3 px-5 py-4">
              <p className="text-sm text-[#1F2937] dark:text-foreground">
                Confirmez en tapant: <code className="rounded bg-muted px-1 py-0.5">{deletePhrase(deleteTarget)}</code>
              </p>
              <Input
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder={deletePhrase(deleteTarget)}
                disabled={deleteBusy}
                className="h-11 rounded-lg"
              />
              {deleteError ? (
                <p className="text-sm text-destructive" role="alert">
                  {deleteError}
                </p>
              ) : null}
            </div>
            <div className="flex justify-end gap-2 border-t border-[#E5E7EB] bg-[#FAFAFA] px-5 py-4 dark:border-border dark:bg-muted/30">
              <Button type="button" variant="outline" className="rounded-lg" onClick={closeDeleteModal} disabled={deleteBusy}>
                Annuler
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="rounded-lg"
                onClick={onConfirmDeleteAdmin}
                disabled={deleteBusy || deleteConfirmText.trim().toLowerCase() !== deletePhrase(deleteTarget).trim().toLowerCase()}
              >
                {deleteBusy ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    Suppression…
                  </>
                ) : (
                  <>
                    <Trash2 className="size-4" aria-hidden />
                    Supprimer
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {historyTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
          role="presentation"
        >
          <button
            type="button"
            className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
            aria-label="Fermer la fenêtre"
            onClick={closeHistoryModal}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${modalId}-history-title`}
            className="relative z-10 flex max-h-[min(90vh,680px)] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
              <div className="min-w-0">
                <h2
                  id={`${modalId}-history-title`}
                  className="text-lg font-semibold text-[#1F2937] dark:text-foreground"
                >
                  Historique
                </h2>
                <p className="mt-1 truncate text-sm text-[#6B7280] dark:text-muted-foreground">
                  {historyTarget.fullName?.trim() || historyTarget.email}
                  <span className="text-[#9CA3AF]"> · {historyTarget.email}</span>
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-lg"
                  disabled={historyLoading}
                  onClick={() => void historyAuditQuery.refetch()}
                >
                  {historyLoading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                  Actualiser
                </Button>
                <button
                  type="button"
                  className="rounded-lg p-2 text-[#6B7280] hover:bg-[#f4f7f6] dark:hover:bg-muted"
                  onClick={closeHistoryModal}
                  aria-label="Fermer"
                >
                  <X className="size-5" aria-hidden />
                </button>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              {historyError ? (
                <p className="mb-3 text-sm text-destructive" role="alert">
                  {historyError}
                </p>
              ) : null}
              {historyLoading && historyRows.length === 0 ? (
                <SkeletonTable
                  rows={6}
                  columns={4}
                  columnWidths={['1.1fr', '100px', '2.2fr', '1.2fr']}
                  cellKinds={['date', 'badge', 'long', 'short']}
                />
              ) : historyRows.length === 0 ? (
                <p className="text-sm text-[#6B7280] dark:text-muted-foreground">
                  Aucune action journalisée pour cet utilisateur.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg ring-1 ring-[#E5E7EB]/80 dark:ring-border">
                  <Table>
                    <TableHeader>
                      <TableRow className="border-[#E5E7EB] hover:bg-transparent dark:border-border">
                      <TableHead className="w-10 text-center">
                        <input
                          type="checkbox"
                          aria-label="Selectionner tout l'historique"
                          className="size-4 cursor-pointer rounded border-slate-300 align-middle accent-[#1F2937]"
                          onChange={(e) => {
                            const table = e.currentTarget.closest('table')
                            if (!table) return
                            const boxes = table.querySelectorAll<HTMLInputElement>(
                              'tbody input[type="checkbox"][data-row-select="true"]',
                            )
                            boxes.forEach((box) => {
                              box.checked = e.currentTarget.checked
                            })
                          }}
                        />
                      </TableHead>
                        <TableHead className="text-[#6B7280] dark:text-muted-foreground">Date</TableHead>
                        <TableHead className="text-[#6B7280] dark:text-muted-foreground">Type d’action</TableHead>
                        <TableHead className="text-[#6B7280] dark:text-muted-foreground">Description</TableHead>
                        <TableHead className="text-[#6B7280] dark:text-muted-foreground">Ressource</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {historyRows.map((log) => (
                        <TableRow key={log.id} className="border-[#E5E7EB] dark:border-border">
                        <TableCell className="w-10 align-middle">
                          <input
                            type="checkbox"
                            aria-label={`Selectionner l'historique ${log.id}`}
                            data-row-select="true"
                            className="size-4 cursor-pointer rounded border-slate-300 align-middle accent-[#1F2937]"
                          />
                        </TableCell>
                          <TableCell className="whitespace-nowrap text-xs text-[#6B7280] dark:text-muted-foreground">
                            {historyDtf.format(new Date(log.createdAt))}
                          </TableCell>
                          <TableCell>
                            <Badge variant="secondary" className={auditMethodBadgeClass(log.method)} title={log.method}>
                              {auditHttpMethodFriendlyLabel(log.method)}
                            </Badge>
                          </TableCell>
                          <TableCell className="max-w-[320px] text-sm text-[#1F2937] dark:text-foreground">
                            <span className="line-clamp-2">{auditDescriptionDisplay(log)}</span>
                          </TableCell>
                          <TableCell className="max-w-[200px] truncate font-mono text-xs text-[#6B7280] dark:text-muted-foreground">
                            {log.path}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}

      <article className={cn(academyCard)}>
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] px-6 py-5 dark:border-border">
          <div className="flex items-center gap-2">
            <Users className="size-5 text-[#26A69A]" aria-hidden />
            <h2 className="text-base font-semibold text-[#1F2937] dark:text-foreground">
              Employés
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-lg"
              onClick={() => void adminsQuery.refetch()}
              disabled={loading}
            >
              {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              Actualiser
            </Button>
          </div>
        </header>
        <div className="px-6 py-4">
          {listError ? (
            <p className="text-sm text-destructive" role="alert">
              {listError}
            </p>
          ) : loading ? (
            <div className="py-2">
              <SkeletonTable
                rows={7}
                columns={10}
                columnWidths={['1fr', '1.3fr', '0.9fr', '0.75fr', '0.8fr', '1.2fr', '1.1fr', '1fr', '1fr', '72px']}
                cellKinds={['short', 'long', 'medium', 'medium', 'badge', 'long', 'long', 'date', 'medium', 'icon']}
              />
            </div>
          ) : (
              <Table>
                <TableHeader>
                  <TableRow className="border-[#E5E7EB] hover:bg-transparent dark:border-border">
                    <TableHead className="w-10 text-center">
                      <input
                        type="checkbox"
                        aria-label="Selectionner tous les employes"
                        className="size-4 cursor-pointer rounded border-slate-300 align-middle accent-[#1F2937]"
                        onChange={(e) => {
                          const table = e.currentTarget.closest('table')
                          if (!table) return
                          const boxes = table.querySelectorAll<HTMLInputElement>(
                            'tbody input[type="checkbox"][data-row-select="true"]',
                          )
                          boxes.forEach((box) => {
                            box.checked = e.currentTarget.checked
                          })
                        }}
                      />
                    </TableHead>
                    <TableHead className="text-[#6B7280] dark:text-muted-foreground">Nom</TableHead>
                    <TableHead className="text-[#6B7280] dark:text-muted-foreground">E-mail</TableHead>
                    <TableHead className="text-[#6B7280] dark:text-muted-foreground">Téléphone</TableHead>
                    <TableHead className="whitespace-nowrap text-[#6B7280] dark:text-muted-foreground">
                      Rémunération
                    </TableHead>
                    <TableHead className="text-[#6B7280] dark:text-muted-foreground">Type</TableHead>
                    <TableHead className="text-[#6B7280] dark:text-muted-foreground">Poste</TableHead>
                    <TableHead className="max-w-[200px] text-[#6B7280] dark:text-muted-foreground">
                      Boutiques
                    </TableHead>
                    <TableHead className="text-[#6B7280] dark:text-muted-foreground">Créé le</TableHead>
                    <TableHead className="text-[#6B7280] dark:text-muted-foreground">Créé par</TableHead>
                    <TableHead className="w-[72px] text-right text-[#6B7280] dark:text-muted-foreground">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {admins.map((row) => (
                    <TableRow key={row.id} className="border-[#E5E7EB] dark:border-border">
                      <TableCell className="w-10 align-middle">
                        <input
                          type="checkbox"
                          aria-label={`Selectionner l'employe ${row.email}`}
                          data-row-select="true"
                          className="size-4 cursor-pointer rounded border-slate-300 align-middle accent-[#1F2937]"
                        />
                      </TableCell>
                      <TableCell className="max-w-[140px]">
                        {row.fullName ? (
                          <span className="font-medium">{row.fullName}</span>
                        ) : (
                          <span className="text-[#9CA3AF]">—</span>
                        )}
                      </TableCell>
                      <TableCell className="font-medium">{row.email}</TableCell>
                      <TableCell className="whitespace-nowrap text-[#6B7280] dark:text-muted-foreground">
                        {row.phone ?? '—'}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm tabular-nums text-[#6B7280] dark:text-muted-foreground">
                        {formatRemunerationCell(row)}
                      </TableCell>
                      <TableCell>
                        {row.isSuperAdmin ? (
                          <Badge className="border-0 bg-[#1F2937] text-[11px] text-primary-foreground dark:bg-primary">
                            Super admin
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="font-normal">
                            Employé
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="max-w-[200px]">
                        {row.roles.length === 0 ? (
                          <span className="text-[#9CA3AF]">—</span>
                        ) : (
                          <span className="text-xs leading-snug">
                            {row.roles.map((r) => r.name).join(', ')}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="max-w-[200px]">
                        {row.isSuperAdmin ? (
                          <span className="text-xs text-[#6B7280] dark:text-muted-foreground">Toutes</span>
                        ) : (row.assignedShopifyStores ?? []).length === 0 ? (
                          <span className="text-[#9CA3AF]">—</span>
                        ) : (
                          <span className="text-xs leading-snug text-[#1F2937] dark:text-foreground">
                            {(row.assignedShopifyStores ?? [])
                              .map((s) => s.storeName?.trim() || s.shopDomain)
                              .join(', ')}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-[#6B7280] dark:text-muted-foreground">
                        {formatCreated(row.createdAt)}
                      </TableCell>
                      <TableCell className="text-[#6B7280] dark:text-muted-foreground">
                        {row.createdBy?.fullName?.trim() || row.createdBy?.email.split('@')[0] || '—'}
                      </TableCell>
                      <TableCell className="text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="rounded-lg"
                              aria-label={`Actions — ${row.fullName?.trim() || row.email}`}
                            >
                              <MoreHorizontal className="size-4" aria-hidden />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="min-w-[11rem]">
                            <DropdownMenuItem onSelect={() => openHistoryModal(row)}>
                              <History className="size-4" aria-hidden />
                              Historique
                            </DropdownMenuItem>
                            {!row.isSuperAdmin ? (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onSelect={() => openEditModal(row)}>
                                  <Pencil className="size-4" aria-hidden />
                                  Modifier
                                </DropdownMenuItem>
                                <DropdownMenuItem variant="destructive" onSelect={() => openDeleteModal(row)}>
                                  <Trash2 className="size-4" aria-hidden />
                                  Supprimer
                                </DropdownMenuItem>
                              </>
                            ) : null}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
          )}
        </div>
      </article>
        </>
      ) : null}
    </div>
  )
}
