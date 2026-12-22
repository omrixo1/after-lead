import {
  BadRequestException,
  Injectable,
} from '@nestjs/common'
import { MembershipRole, type Prisma, type Tenant } from '@prisma/client'

import { usableLogoUrl } from '@afterlead/shared'

import { seedTenantDefaults } from './tenant-seed'

/** URL-safe slug for tenant URLs; trims, lowercases ascii, hyphenates alphanumerics. */
export function slugifyTenantName(raw: string): string {
  const s = raw
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
  return s.length > 0 ? s : 'tenant'
}

@Injectable()
export class TenantProvisioningService {
  /**
   * Idempotent-ish at the tenant slug level: allocates a unique slug (suffix if taken).
   * Must run inside an interactive transaction alongside user creation when used from register.
   */
  async provisionTenant(
    tx: Prisma.TransactionClient,
    input: {
      tenantName: string
      tenantSlug?: string | null
      adminUserId: string
      logo?: string | null
    },
  ): Promise<Tenant> {
    const name = input.tenantName.trim()
    if (!name) {
      throw new BadRequestException('tenantName ne peut pas être vide')
    }

    let base = (input.tenantSlug?.trim() || slugifyTenantName(name)).trim()
    if (!base) base = 'tenant'

    let slug = base
    let suffix = 2
    // eslint-disable-next-line no-await-in-loop
    while (await tx.tenant.findUnique({ where: { slug } })) {
      slug = `${base}-${suffix}`
      suffix += 1
    }

    const logo = usableLogoUrl(input.logo)
    const tenant = await tx.tenant.create({
      data: {
        name,
        slug,
        ...(logo ? { appearanceDefaults: { workspaceLogo: logo } } : {}),
      },
    })

    await tx.user.update({
      where: { id: input.adminUserId },
      data: { tenantId: tenant.id },
    })

    await tx.membership.create({
      data: {
        userId: input.adminUserId,
        tenantId: tenant.id,
        role: MembershipRole.OWNER,
      },
    })

    // Semis complet du tenant (étapes, boutique + canal système Manuel,
    // entrepôt principal, règles de stock) : c’est le seul moment où l’on
    // crée ces lignes par défaut, avec l’existant couvert par migration.
    await seedTenantDefaults(tx, tenant.id)

    return tenant
  }
}
