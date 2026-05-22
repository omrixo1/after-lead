import {
  BadRequestException,
  Injectable,
} from '@nestjs/common'
import type { Tenant } from '@prisma/client'
import type { Prisma } from '@prisma/client'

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

    const tenant = await tx.tenant.create({
      data: { name, slug },
    })

    await tx.appSettings.create({
      data: {
        tenantId: tenant.id,
        fulfillmentActiveModes: [] as Prisma.InputJsonValue,
      },
    })

    await tx.user.update({
      where: { id: input.adminUserId },
      data: { tenantId: tenant.id },
    })

    await tx.warehouse.create({
      data: {
        tenantId: tenant.id,
        name: 'Entrepôt principal',
        isDefault: true,
      },
    })

    await tx.fulfillmentConfig.create({
      data: {
        tenantId: tenant.id,
        name: 'Livraison interne',
        isDefault: true,
        type: 'LIVRAISON_INTERNE',
      },
    })

    return tenant
  }
}
