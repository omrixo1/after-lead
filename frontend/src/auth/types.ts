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

export type AuthUser = {
  id: string
  email: string
  isSuperAdmin: boolean
  /** Présent après inscription / tenant assigné au compte ERP. */
  tenantId?: string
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
