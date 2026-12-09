import { BadRequestException } from '@nestjs/common'

import { getJobsScope, isProductionRuntime } from '../common/background-jobs'
import type { PrismaService } from '../prisma/prisma.service'

/** Carrier key of the sandbox carrier (« Mode test »): fake tracking numbers, no network call. */
export const MOCK_CARRIER_KEY = 'test'

/** Workspaces that may hold a test carrier (our own test workspaces by default). */
export function mockCarrierSlugs(env: NodeJS.ProcessEnv = process.env): string[] {
  const raw = (env.MOCK_CARRIER_TENANTS ?? 'vea,wms-demo-test').trim()
  return raw
    .split(/[\s,;]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
}

const SLUG_TTL_MS = 60_000
const slugCache = new Map<string, { at: number; slug: string }>()

async function slugOf(prisma: Pick<PrismaService, 'tenant'>, tenantId: string): Promise<string> {
  // Jest mocks often reuse the same tenantId with different slugs — never cache there.
  if (!process.env.JEST_WORKER_ID) {
    const hit = slugCache.get(tenantId)
    if (hit && Date.now() - hit.at < SLUG_TTL_MS) return hit.slug
  }
  const row = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { slug: true } })
  const slug = (row?.slug ?? '').toLowerCase()
  if (!process.env.JEST_WORKER_ID) slugCache.set(tenantId, { at: Date.now(), slug })
  return slug
}

/** The test carrier exists for our own test workspaces only. */
export async function isMockCarrierTenant(prisma: Pick<PrismaService, 'tenant'>, tenantId: string): Promise<boolean> {
  return mockCarrierSlugs().includes(await slugOf(prisma, tenantId))
}

/**
 * Every call that creates a parcel at a carrier goes through here.
 *  - test carrier: our test workspaces only;
 *  - real carrier: never from a dev machine, except for the allowlisted test workspaces (JOBS_TENANT_ALLOWLIST).
 */
export async function assertCarrierCallAllowed(
  prisma: Pick<PrismaService, 'tenant'>,
  tenantId: string,
  carrierKey: string,
): Promise<void> {
  if (carrierKey === MOCK_CARRIER_KEY) {
    if (!(await isMockCarrierTenant(prisma, tenantId))) {
      throw new BadRequestException('Mode test indisponible pour cet espace')
    }
    return
  }
  if (process.env.JEST_WORKER_ID || isProductionRuntime()) return
  const scope = getJobsScope()
  const slug = await slugOf(prisma, tenantId)
  if (scope.mode === 'allowlist' && scope.slugs.includes(slug)) return
  throw new BadRequestException('Envoi transporteur réel bloqué hors production (espace non autorisé)')
}
