export type RoleRef = {
  id: string
  slug: string
  name: string
}

export type AssignedShopifyStoreRef = {
  id: string
  shopDomain: string
  storeName: string | null
}

export type PlatformRole = 'SUPER_ADMIN' | 'PLATFORM_ADMIN' | null

export type MembershipRole = 'OWNER' | 'TENANT_ADMIN' | 'AGENT'

export type PlatformPermission =
  | 'TENANTS_READ'
  | 'TENANTS_MANAGE'
  | 'USERS_READ'
  | 'USERS_MANAGE'
  | 'BILLING_READ'
  | 'BILLING_MANAGE'
  | 'AUDIT_READ'

export type AuthUser = {
  id: string
  email: string
  isSuperAdmin: boolean
  platformRole?: PlatformRole
  status?: 'ACTIVE' | 'DISABLED' | 'INVITED'
  permissions?: PlatformPermission[]
  /** Tenant actif issu de Membership (pas User.tenantId). */
  tenantId?: string
  membershipRole?: MembershipRole
  roles: RoleRef[]
  fullName?: string
  phone?: string
  /** Montant en TND (RH) — période selon `salaryPaymentType`. */
  salaryTnd?: number
  /** monthly | weekly | per_task — présent si `salaryTnd` est défini. */
  salaryPaymentType?: 'monthly' | 'weekly' | 'per_task'
  /** Routes/modules frontend autorisés pour les employés non super-admin. */
  moduleAccess?: string[]
  /** Boutiques Shopify autorisées (admins non super). */
  assignedShopifyStores?: AssignedShopifyStoreRef[]
  sessionId?: string
}

export type LoginResponse = {
  access_token: string
  refresh_token?: string
  expiresIn?: number
  user: AuthUser
}
