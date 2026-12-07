/**
 * Merge two workspaces belonging to the same OWNER user.
 *
 * DRY-RUN BY DEFAULT (zero database writes unless `--apply` is explicitly passed).
 *
 * Store connections move by tenantId only (same id → same webhook URL, credentials and HMAC secret; no
 * reinstall). On --apply their webhook processing is paused, in-flight receipts drained, then resumed after
 * the move, and the webhook diagnose of each moved connection is added to the report.
 *
 * Non-test workspaces require `--confirm=<from-slug>` together with `--apply`.
 * Test workspaces: `vea`, `wms-demo-test` only.
 *
 * Usage:
 *   npx ts-node scripts/merge-workspaces.ts --from=<source-slug> --into=<target-slug>
 *   npx ts-node scripts/merge-workspaces.ts --apply --confirm=<source-slug> --from=<source-slug> --into=<target-slug>
 */
import 'dotenv/config'

import { PrismaClient } from '@prisma/client'

import {
  formatWorkspaceMergeReport,
  mergeWorkspaces,
  type ConnectionDiagnoseResult,
} from '../src/tenant/workspace-merge'
import { assertApplyWorkspaceAllowed } from '../src/tenant/workspace-merge-estimate'

function parseArgs(argv: string[]): {
  fromSlug: string
  intoSlug: string
  apply: boolean
  json: boolean
  confirmFromSlug: string | null
} {
  let fromSlug = ''
  let intoSlug = ''
  let apply = false
  let json = false
  let confirmFromSlug: string | null = null

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!
    if (arg === '--apply') {
      apply = true
    } else if (arg === '--json') {
      json = true
    } else if (arg.startsWith('--confirm=')) {
      confirmFromSlug = arg.slice('--confirm='.length).trim()
    } else if (arg === '--confirm' && argv[i + 1]) {
      confirmFromSlug = argv[++i]!.trim()
    } else if (arg.startsWith('--from=')) {
      fromSlug = arg.slice('--from='.length).trim()
    } else if (arg === '--from' && argv[i + 1]) {
      fromSlug = argv[++i]!.trim()
    } else if (arg.startsWith('--into=')) {
      intoSlug = arg.slice('--into='.length).trim()
    } else if (arg === '--into' && argv[i + 1]) {
      intoSlug = argv[++i]!.trim()
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }

  if (!fromSlug || !intoSlug) {
    throw new Error(
      'Usage: npx ts-node scripts/merge-workspaces.ts [--apply --confirm=<from-slug>] --from=<slug> --into=<slug> [--json]',
    )
  }

  return { fromSlug, intoSlug, apply, json, confirmFromSlug }
}

/**
 * Webhook diagnose of a moved connection (same checks as Réglages › Intégrations). Boots the Nest context
 * lazily, with background jobs off in this process, only on --apply when a connection moved.
 */
function lazyDiagnose(): { diagnose: (connectionId: string) => Promise<ConnectionDiagnoseResult>; close: () => Promise<void> } {
  let ctx: Promise<{
    close: () => Promise<void>
    run: (connectionId: string) => Promise<ConnectionDiagnoseResult>
  }> | null = null
  const boot = async () => {
    process.env.DISABLE_BACKGROUND_JOBS = 'true'
    process.env.E2E_SKIP_WEBHOOK_BOOT = '1'
    const { NestFactory } = await import('@nestjs/core')
    const { AppModule } = await import('../src/app.module')
    const { WebhookDiagnoseService } = await import('../src/apps/core/webhook-diagnose.service')
    const { PrismaService } = await import('../src/prisma/prisma.service')
    const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] })
    const service = app.get(WebhookDiagnoseService)
    const db = app.get(PrismaService)
    return {
      close: () => app.close(),
      run: async (connectionId: string) => {
        const connection = await db.appConnection.findUniqueOrThrow({ where: { id: connectionId } })
        if (connection.provider !== 'shopify') {
          return { checks: [{ name: 'Diagnose', ok: true, detail: `no webhook diagnose for ${connection.provider}` }] }
        }
        return service.diagnoseShopify(connection)
      },
    }
  }
  return {
    diagnose: async (connectionId) => (await (ctx ??= boot())).run(connectionId),
    close: async () => {
      if (ctx) await (await ctx).close()
    },
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.apply) {
    assertApplyWorkspaceAllowed({
      fromSlug: args.fromSlug,
      intoSlug: args.intoSlug,
      confirmFromSlug: args.confirmFromSlug,
    })
  }
  const prisma = new PrismaClient()
  const diag = lazyDiagnose()
  try {
    const report = await mergeWorkspaces(prisma, {
      fromSlug: args.fromSlug,
      intoSlug: args.intoSlug,
      apply: args.apply,
      diagnose: args.apply ? diag.diagnose : undefined,
    })
    if (args.json) {
      console.log(JSON.stringify(report, null, 2))
    } else {
      console.log(formatWorkspaceMergeReport(report))
    }
    if (!args.apply && report.blockedReasons.length > 0) {
      process.exitCode = 2
    }
  } finally {
    await diag.close()
    await prisma.$disconnect()
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err))
  process.exit(1)
})
