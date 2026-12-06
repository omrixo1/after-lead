import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Dev-only startup check: every scalar field of the Prisma schema must exist as a column
 * in the connected database. A missing column means a migration was committed (or the
 * client regenerated) but never applied, and every query touching that model 500s.
 * Pure helpers here; `PrismaService.onModuleInit` wires them in non-production only.
 */

export type DmmfModelLike = {
  name: string
  dbName?: string | null
  fields: ReadonlyArray<{ name: string; kind: string; dbName?: string | null }>
}

export type MissingColumn = { model: string; field: string; table: string; column: string }

/** `dbColumns` keys are `table.column`. */
export function findMissingColumns(
  models: ReadonlyArray<DmmfModelLike>,
  dbColumns: ReadonlySet<string>,
): MissingColumn[] {
  const missing: MissingColumn[] = []
  for (const model of models) {
    const table = model.dbName ?? model.name
    for (const field of model.fields) {
      // Relations (kind 'object') and unsupported types have no direct column of that name.
      if (field.kind !== 'scalar' && field.kind !== 'enum') continue
      const column = field.dbName ?? field.name
      if (!dbColumns.has(`${table}.${column}`)) {
        missing.push({ model: model.name, field: field.name, table, column })
      }
    }
  }
  return missing
}

/** Local migration folders that `_prisma_migrations` does not list as finished. */
export function findPendingMigrations(
  localMigrations: readonly string[],
  appliedMigrations: ReadonlySet<string>,
): string[] {
  return localMigrations.filter((name) => !appliedMigrations.has(name)).sort()
}

/** Pending migrations whose SQL mentions one of the missing columns: the likely culprits. */
export function culpritMigrations(
  missing: readonly MissingColumn[],
  sqlByMigration: ReadonlyMap<string, string>,
): string[] {
  const out: string[] = []
  for (const [name, sql] of sqlByMigration) {
    if (missing.some((m) => sql.includes(`"${m.column}"`))) out.push(name)
  }
  return out.sort()
}

export function formatSchemaDriftReport(input: {
  missing: readonly MissingColumn[]
  pending: readonly string[]
  culprits: readonly string[]
}): string {
  const lines = [
    '[schema-drift] DATABASE IS BEHIND THE PRISMA SCHEMA: queries on these models will fail (500).',
    `Missing columns (${input.missing.length}):`,
    ...input.missing.map((m) => `  - ${m.table}.${m.column}  (model ${m.model}.${m.field})`),
  ]
  if (input.culprits.length > 0) {
    lines.push('Migration(s) that add them (not applied on this database):')
    lines.push(...input.culprits.map((n) => `  - ${n}`))
  }
  if (input.pending.length > 0) {
    lines.push(
      `Local migrations not recorded in _prisma_migrations (${input.pending.length}; some may have been applied by hand):`,
    )
    lines.push(...input.pending.map((n) => `  - ${n}`))
  }
  lines.push(
    'Fix: show the migration SQL to the owner, take a backup, apply it, then `prisma migrate resolve --applied <name>`.',
    'Never run migrate deploy/dev from a local machine against the shared database. Disable this check with SCHEMA_DRIFT_CHECK=0.',
  )
  return lines.join('\n')
}

/** Folder with the migrations: `backend/prisma/migrations` whether run from backend/ or the repo root. */
export function resolveMigrationsDir(cwd = process.cwd()): string | null {
  for (const candidate of [join(cwd, 'prisma', 'migrations'), join(cwd, 'backend', 'prisma', 'migrations')]) {
    if (existsSync(candidate)) return candidate
  }
  return null
}

export function readLocalMigrations(dir: string): { names: string[]; sql: Map<string, string> } {
  const names = readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^\d+_/.test(d.name))
    .map((d) => d.name)
    .sort()
  const sql = new Map<string, string>()
  for (const name of names) {
    const file = join(dir, name, 'migration.sql')
    if (existsSync(file)) sql.set(name, readFileSync(file, 'utf8'))
  }
  return { names, sql }
}

type QueryClient = {
  $queryRaw: <T = unknown>(query: TemplateStringsArray, ...values: unknown[]) => Promise<T>
}

/**
 * Compares the generated Prisma datamodel with information_schema (read-only, 1-2 queries).
 * Returns the report text, or null when the database is in sync.
 */
export async function buildSchemaDriftReport(
  client: QueryClient,
  models: ReadonlyArray<DmmfModelLike>,
  migrationsDir: string | null = resolveMigrationsDir(),
): Promise<string | null> {
  const rows = await client.$queryRaw<Array<{ table_name: string; column_name: string }>>`
    SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = current_schema()`
  const dbColumns = new Set(rows.map((r) => `${r.table_name}.${r.column_name}`))
  const missing = findMissingColumns(models, dbColumns)
  if (missing.length === 0) return null

  let pending: string[] = []
  let culprits: string[] = []
  if (migrationsDir) {
    const local = readLocalMigrations(migrationsDir)
    let applied = new Set<string>()
    try {
      const done = await client.$queryRaw<Array<{ migration_name: string }>>`
        SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL`
      applied = new Set(done.map((r) => r.migration_name))
    } catch {
      /* no _prisma_migrations table: treat everything as pending */
    }
    pending = findPendingMigrations(local.names, applied)
    culprits = culpritMigrations(
      missing,
      new Map([...local.sql].filter(([name]) => pending.includes(name))),
    )
  }
  return formatSchemaDriftReport({ missing, pending, culprits })
}
