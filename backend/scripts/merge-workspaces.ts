/**
 * Merge two workspaces belonging to the same OWNER user.
 *
 * DRY-RUN BY DEFAULT (zero database writes unless `--apply` is explicitly passed).
 *
 * Usage:
 *   npx ts-node scripts/merge-workspaces.ts --from=<source-slug> --into=<target-slug>
 *   npx ts-node scripts/merge-workspaces.ts --apply --from=<source-slug> --into=<target-slug>
 */
import 'dotenv/config'

import { PrismaClient } from '@prisma/client'

import { formatWorkspaceMergeReport, mergeWorkspaces } from '../src/tenant/workspace-merge'

function parseArgs(argv: string[]): { fromSlug: string; intoSlug: string; apply: boolean; json: boolean } {
  let fromSlug = ''
  let intoSlug = ''
  let apply = false
  let json = false

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!
    if (arg === '--apply') {
      apply = true
    } else if (arg === '--json') {
      json = true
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
      'Usage: npx ts-node scripts/merge-workspaces.ts [--apply] --from=<slug> --into=<slug> [--json]',
    )
  }

  return { fromSlug, intoSlug, apply, json }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const prisma = new PrismaClient()
  try {
    const report = await mergeWorkspaces(prisma, {
      fromSlug: args.fromSlug,
      intoSlug: args.intoSlug,
      apply: args.apply,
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
    await prisma.$disconnect()
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err))
  process.exit(1)
})
