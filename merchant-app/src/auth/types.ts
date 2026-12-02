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

export type MembershipRole = 'OWNER' | 'TENANT_ADMIN' | 'AGENT' | 'COURIER' | 'PREPARATEUR'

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
  /** Active workspace for THIS session (from JWT / AuthSession — not User.tenantId). */
  tenantId?: string
  membershipRole?: MembershipRole
  /** Nom / logo / slug de l’espace actif (onglet navigateur + switcher). */
  tenantName?: string
  tenantLogo?: string | null
  tenantSlug?: string
  roles: RoleRef[]
  fullName?: string
  phone?: string
  /** Montant en TND (RH) — période selon `salaryPaymentType`. */
  salaryTnd?: number
  /** monthly | weekly | per_task — présent si `salaryTnd` est défini. */
  salaryPaymentType?: 'monthly' | 'weekly' | 'per_task'
  /** Boutiques Shopify autorisées (admins non super). */
  assignedShopifyStores?: AssignedShopifyStoreRef[]
  sessionId?: string
  /** Admin-set / temporary password: must be changed before using the app. */
  mustChangePassword?: boolean
}

export type LoginResponse = {
  access_token: string
  refresh_token?: string
  expiresIn?: number
  user: AuthUser
}
