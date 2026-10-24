/**
 * One-shot: copy a Shopify tenant (+ users, memberships, AppConnection, ConnectionRequest, orders)
 * from une DB source (souvent Supabase) → Postgres local.
 *
 * SOURCE_DATABASE_URL est OBLIGATOIRE (jamais lu depuis .env / DIRECT_URL / DATABASE_URL).
 *
 * Usage (from backend/):
 *   SOURCE_DATABASE_URL='postgresql://…@….supabase.com:5432/postgres' \
 *     npm run db:copy-from-supabase
 *   # ou depuis le fichier isolé :
 *   SOURCE_DATABASE_URL="$(grep '^DIRECT_URL=' .env.supabase | cut -d= -f2- | tr -d '"')" \
 *     npm run db:copy-from-supabase
 *
 * Optional:
 *   COPY_SHOP=afterlead-test.myshopify.com
 *   COPY_TENANT_SLUG=vea
 *   COPY_YES=1   # skip interactive confirmation (CI only)
 *   TARGET_DATABASE_URL=postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead
 */
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'crypto'
import * as readline from 'readline'

import { Prisma, PrismaClient } from '@prisma/client'

const PREFIX = 'enc:gcm1:'
const LOCAL_URL =
  process.env.TARGET_DATABASE_URL ||
  'postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead'
const SOURCE_URL = (process.env.SOURCE_DATABASE_URL || '').trim()

if (!SOURCE_URL) {
  throw new Error(
    'SOURCE_DATABASE_URL est obligatoire. Exemple :\n' +
      '  SOURCE_DATABASE_URL="$(grep \'^DIRECT_URL=\' .env.supabase | cut -d= -f2- | tr -d \'"\')" npm run db:copy-from-supabase\n' +
      'Ne pas utiliser DATABASE_URL / DIRECT_URL du .env (dev = local uniquement).',
  )
}

function maskUrl(url: string): string {
  return url.replace(/:([^:@/]+)@/, ':***@')
}

async function confirmCopy(source: string, target: string): Promise<void> {
  if (process.env.COPY_YES === '1') {
    console.log('COPY_YES=1 — confirmation sautée')
    return
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  const answer = await new Promise<string>((resolve) => {
    rl.question(
      `\nCopier depuis\n  ${maskUrl(source)}\nvers\n  ${maskUrl(target)}\n?\nTapez YES pour continuer : `,
      resolve,
    )
  })
  rl.close()
  if (answer.trim() !== 'YES') {
    throw new Error('Annulé (réponse ≠ YES)')
  }
}

function jsonInput(
  value: Prisma.JsonValue | null | undefined,
): Prisma.InputJsonValue | typeof Prisma.JsonNull | undefined {
  if (value === undefined) return undefined
  if (value === null) return Prisma.JsonNull
  return value as Prisma.InputJsonValue
}

const sourceKey = createHash('sha256')
  .update(
    (process.env.SOURCE_ENCRYPTION_KEY ||
      process.env.APP_CREDENTIALS_ENCRYPTION_KEY ||
      '').trim(),
    'utf8',
  )
  .digest()
const targetKey = createHash('sha256')
  .update(
    (process.env.TARGET_ENCRYPTION_KEY ||
      process.env.APP_CREDENTIALS_ENCRYPTION_KEY ||
      '').trim(),
    'utf8',
  )
  .digest()

if (sourceKey.length !== 32 || targetKey.length !== 32) {
  throw new Error('APP_CREDENTIALS_ENCRYPTION_KEY (source/target) manquant')
}

function decryptJson(stored: string, key: Buffer): Record<string, unknown> {
  if (!stored.startsWith(PREFIX)) throw new Error('credentialsEnc invalide')
  const parts = stored.slice(PREFIX.length).split(':')
  if (parts.length !== 3) throw new Error('credentialsEnc invalide')
  const [ivB64, tagB64, dataB64] = parts
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'))
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'))
  const plain = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64')),
    decipher.final(),
  ]).toString('utf8')
  return JSON.parse(plain) as Record<string, unknown>
}

function encryptJson(value: Record<string, unknown>, key: Buffer): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([
    cipher.update(Buffer.from(JSON.stringify(value), 'utf8')),
    cipher.final(),
  ])
  const tag = cipher.getAuthTag()
  return `${PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`
}

function reencryptCredentials(enc: string): string {
  const plain = decryptJson(enc, sourceKey)
  return encryptJson(plain, targetKey)
}

async function main() {
  const shopFilter =
    process.env.COPY_SHOP?.trim().toLowerCase() || 'afterlead-test.myshopify.com'
  const slugFilter = process.env.COPY_TENANT_SLUG?.trim().toLowerCase()

  await confirmCopy(SOURCE_URL, LOCAL_URL)

  const source = new PrismaClient({ datasources: { db: { url: SOURCE_URL } } })
  const target = new PrismaClient({ datasources: { db: { url: LOCAL_URL } } })

  console.log(`SOURCE → ${maskUrl(SOURCE_URL)}`)
  console.log(`TARGET → ${maskUrl(LOCAL_URL)}`)
  console.log(`shop=${shopFilter} slug=${slugFilter || '*'}`)

  const conn = await source.appConnection.findFirst({
    where: {
      provider: 'shopify',
      externalAccountId: shopFilter,
      ...(slugFilter ? { tenant: { slug: slugFilter } } : {}),
    },
    include: { tenant: true },
  })
  if (!conn) throw new Error(`AppConnection shopify introuvable pour ${shopFilter}`)

  const tenantId = conn.tenantId
  console.log(`tenant=${conn.tenant.name} (${conn.tenant.slug}) id=${tenantId}`)

  const memberships = await source.membership.findMany({ where: { tenantId } })
  const userIds = [...new Set(memberships.map((m) => m.userId))]
  const requests = await source.connectionRequest.findMany({ where: { tenantId } })
  for (const r of requests) {
    if (!userIds.includes(r.requestedById)) userIds.push(r.requestedById)
  }
  const users = await source.user.findMany({ where: { id: { in: userIds } } })
  const prefs = await source.userPreference.findMany({ where: { userId: { in: userIds } } })
  const settings = await source.tenantConfirmationSettings.findUnique({
    where: { tenantId },
  })
  const orders = await source.order.findMany({ where: { tenantId } })
  const orderIds = orders.map((o) => o.id)
  const history =
    orderIds.length === 0
      ? []
      : await source.orderStatusHistory.findMany({ where: { orderId: { in: orderIds } } })

  console.log(
    `users=${users.length} memberships=${memberships.length} requests=${requests.length} orders=${orders.length} history=${history.length}`,
  )

  // Smoke-test decrypt before writing
  reencryptCredentials(conn.credentialsEnc)
  console.log('credentials decrypt/re-encrypt OK')

  await target.$transaction(async (tx) => {
    await tx.tenant.upsert({
      where: { id: conn.tenant.id },
      create: {
        id: conn.tenant.id,
        name: conn.tenant.name,
        slug: conn.tenant.slug,
        createdAt: conn.tenant.createdAt,
        updatedAt: conn.tenant.updatedAt,
      },
      update: {
        name: conn.tenant.name,
        slug: conn.tenant.slug,
        updatedAt: conn.tenant.updatedAt,
      },
    })

    for (const u of users) {
      await tx.user.upsert({
        where: { id: u.id },
        create: {
          id: u.id,
          email: u.email,
          passwordHash: u.passwordHash,
          googleId: u.googleId,
          fullName: u.fullName,
          phone: u.phone,
          isSuperAdmin: u.isSuperAdmin,
          platformRole: u.platformRole,
          status: u.status,
          tokenVersion: u.tokenVersion,
          lastLoginAt: u.lastLoginAt,
          totpSecretEnc: u.totpSecretEnc,
          totpEnabled: u.totpEnabled,
          totpVerifiedAt: u.totpVerifiedAt,
          createdAt: u.createdAt,
          updatedAt: u.updatedAt,
          createdById: null,
          tenantId: u.tenantId === tenantId ? tenantId : u.tenantId,
        },
        update: {
          email: u.email,
          passwordHash: u.passwordHash,
          googleId: u.googleId,
          fullName: u.fullName,
          phone: u.phone,
          status: u.status,
          tenantId: u.tenantId === tenantId ? tenantId : u.tenantId,
          updatedAt: u.updatedAt,
        },
      })
    }

    for (const p of prefs) {
      await tx.userPreference.upsert({
        where: { userId: p.userId },
        create: { ...p },
        update: {
          weeklyDigest: p.weeklyDigest,
          securityAlerts: p.securityAlerts,
          locale: p.locale,
          timezone: p.timezone,
          fontScale: p.fontScale,
          cardDensity: p.cardDensity,
          sidebarSize: p.sidebarSize,
          contentWidth: p.contentWidth,
          updatedAt: p.updatedAt,
        },
      })
    }

    for (const m of memberships) {
      await tx.membership.upsert({
        where: { userId_tenantId: { userId: m.userId, tenantId: m.tenantId } },
        create: {
          id: m.id,
          userId: m.userId,
          tenantId: m.tenantId,
          role: m.role,
          disabledAt: m.disabledAt,
          dailyConfirmationGoal: m.dailyConfirmationGoal,
          confirmationPrefs: jsonInput(m.confirmationPrefs),
          createdAt: m.createdAt,
          updatedAt: m.updatedAt,
        },
        update: {
          role: m.role,
          disabledAt: m.disabledAt,
          dailyConfirmationGoal: m.dailyConfirmationGoal,
          confirmationPrefs: jsonInput(m.confirmationPrefs),
          updatedAt: m.updatedAt,
        },
      })
    }

    const credentialsEnc = reencryptCredentials(conn.credentialsEnc)
    await tx.appConnection.upsert({
      where: { id: conn.id },
      create: {
        id: conn.id,
        tenantId: conn.tenantId,
        provider: conn.provider,
        name: conn.name,
        externalAccountId: conn.externalAccountId,
        credentialsEnc,
        status: conn.status,
        lastSyncAt: conn.lastSyncAt,
        lastError: conn.lastError,
        lastReconciledAt: conn.lastReconciledAt,
        lastReconcileError: conn.lastReconcileError,
        lastWebhookAt: conn.lastWebhookAt,
        lastBootResyncError: conn.lastBootResyncError,
        lastRegisteredCallbackUrl: conn.lastRegisteredCallbackUrl,
        authFailureCount: conn.authFailureCount,
        settings: jsonInput(conn.settings),
        createdAt: conn.createdAt,
        updatedAt: conn.updatedAt,
      },
      update: {
        name: conn.name,
        credentialsEnc,
        status: conn.status,
        lastSyncAt: conn.lastSyncAt,
        lastError: conn.lastError,
        lastReconciledAt: conn.lastReconciledAt,
        lastReconcileError: conn.lastReconcileError,
        lastWebhookAt: conn.lastWebhookAt,
        lastBootResyncError: conn.lastBootResyncError,
        lastRegisteredCallbackUrl: conn.lastRegisteredCallbackUrl,
        authFailureCount: conn.authFailureCount,
        settings: jsonInput(conn.settings),
        updatedAt: conn.updatedAt,
      },
    })

    // Unique (provider, externalAccountId) — upsert by id may collide if another row exists
    const dup = await tx.appConnection.findFirst({
      where: {
        provider: conn.provider,
        externalAccountId: conn.externalAccountId,
        NOT: { id: conn.id },
      },
    })
    if (dup) {
      throw new Error(
        `Collision AppConnection locale ${dup.id} pour ${conn.externalAccountId} — supprimez-la d’abord`,
      )
    }

    for (const r of requests) {
      await tx.connectionRequest.upsert({
        where: { id: r.id },
        create: {
          id: r.id,
          tenantId: r.tenantId,
          provider: r.provider,
          externalAccountId: r.externalAccountId,
          status: r.status,
          requestedById: r.requestedById,
          contactPhone: r.contactPhone,
          notes: r.notes,
          rejectReason: r.rejectReason,
          installUrl: r.installUrl,
          installTokenHash: r.installTokenHash,
          installTokenExpiresAt: r.installTokenExpiresAt,
          connectionId: r.connectionId,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
          readyAt: r.readyAt,
          completedAt: r.completedAt,
          cancelledAt: r.cancelledAt,
        },
        update: {
          status: r.status,
          notes: r.notes,
          rejectReason: r.rejectReason,
          installUrl: r.installUrl,
          installTokenHash: r.installTokenHash,
          installTokenExpiresAt: r.installTokenExpiresAt,
          connectionId: r.connectionId,
          updatedAt: r.updatedAt,
          readyAt: r.readyAt,
          completedAt: r.completedAt,
          cancelledAt: r.cancelledAt,
        },
      })
    }

    if (settings) {
      const {
        tenantId: _t,
        callScript: _callScript,
        callScriptsByConnection: _callScriptsByConnection,
        upsellScriptEnabled: _upsellScriptEnabled,
        upsellScript: _upsellScript,
        ...rest
      } = settings as typeof settings & {
        callScript?: unknown
        callScriptsByConnection?: unknown
        upsellScriptEnabled?: unknown
        upsellScript?: unknown
      }
      const settingsData = {
        ...rest,
        tenantId,
        priorityWeights: jsonInput(settings.priorityWeights as Prisma.JsonValue),
        storePriority: jsonInput(settings.storePriority as Prisma.JsonValue),
        priorityOrder: jsonInput(settings.priorityOrder as Prisma.JsonValue),
      }
      await tx.tenantConfirmationSettings.upsert({
        where: { tenantId },
        create: settingsData as never,
        update: settingsData as never,
      })
    }

    for (const o of orders) {
      await tx.order.upsert({
        where: { id: o.id },
        create: {
          id: o.id,
          tenantId: o.tenantId,
          connectionId: o.connectionId,
          source: o.source,
          externalId: o.externalId,
          externalNumber: o.externalNumber,
          status: o.status,
          currency: o.currency,
          total: o.total,
          shippingFee: o.shippingFee,
          isCod: o.isCod,
          paymentMethod: o.paymentMethod,
          customerName: o.customerName,
          customerPhone: o.customerPhone,
          customerEmail: o.customerEmail,
          shippingCity: o.shippingCity,
          shippingAddress: o.shippingAddress,
          shippingGov: o.shippingGov,
          shippingNotes: o.shippingNotes,
          lines: (jsonInput(o.lines) ?? []) as Prisma.InputJsonValue,
          externalStatus: o.externalStatus,
          cancelled: o.cancelled,
          cancelFlagged: o.cancelFlagged,
          raw: jsonInput(o.raw),
          externalChangedAt: o.externalChangedAt,
          externalChangeSummary: jsonInput(o.externalChangeSummary),
          createdAtExternal: o.createdAtExternal,
          callbackAt: o.callbackAt,
          attemptCount: o.attemptCount,
          unreachableAt: o.unreachableAt,
          promoCode: o.promoCode,
          createdAt: o.createdAt,
          updatedAt: o.updatedAt,
        },
        update: {
          status: o.status,
          total: o.total,
          shippingFee: o.shippingFee,
          customerName: o.customerName,
          customerPhone: o.customerPhone,
          customerEmail: o.customerEmail,
          shippingCity: o.shippingCity,
          shippingAddress: o.shippingAddress,
          shippingGov: o.shippingGov,
          shippingNotes: o.shippingNotes,
          lines: (jsonInput(o.lines) ?? []) as Prisma.InputJsonValue,
          externalStatus: o.externalStatus,
          cancelled: o.cancelled,
          cancelFlagged: o.cancelFlagged,
          raw: jsonInput(o.raw),
          externalChangedAt: o.externalChangedAt,
          externalChangeSummary: jsonInput(o.externalChangeSummary),
          callbackAt: o.callbackAt,
          attemptCount: o.attemptCount,
          unreachableAt: o.unreachableAt,
          connectionId: o.connectionId,
          updatedAt: o.updatedAt,
        },
      })
    }

    for (const h of history) {
      await tx.orderStatusHistory.upsert({
        where: { id: h.id },
        create: { ...h },
        update: {
          fromStatus: h.fromStatus,
          toStatus: h.toStatus,
          actorUserId: h.actorUserId,
          reason: h.reason,
        },
      })
    }
  })

  const localOrders = await target.order.count({ where: { tenantId } })
  const localConn = await target.appConnection.findUnique({ where: { id: conn.id } })
  console.log(
    `Done. local orders=${localOrders} connection status=${localConn?.status} shop=${localConn?.externalAccountId}`,
  )

  await source.$disconnect()
  await target.$disconnect()
}

main().catch(async (e) => {
  console.error(e)
  process.exit(1)
})
