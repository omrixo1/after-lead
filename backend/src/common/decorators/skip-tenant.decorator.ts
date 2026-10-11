import { SetMetadata } from '@nestjs/common'

export const SKIP_TENANT_KEY = 'skipTenant'

/** Routes plateforme / profil compte — pas de `tenantId` JWT requis. */
export const SkipTenantCheck = () => SetMetadata(SKIP_TENANT_KEY, true)
