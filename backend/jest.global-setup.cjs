/**
 * One cloned Postgres schema per Jest worker on afterlead_test.
 * Replaying migrations into a second schema is unsafe (enum checks look at
 * every pg_type, not the current schema), so workers get a clone of public.
 */
'use strict'

const { spawnSync } = require('child_process')
const { assertTestDatabase } = require('./scripts/lib/assert-test-db.cjs')
const { workerSchemaName, assertSchemaName } = require('./scripts/lib/jest-worker-schema.cjs')

const LOCAL_TEST = 'postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead_test'

function quoteIdent(name) {
  return `"${String(name).replace(/"/g, '""')}"`
}

async function clonePublicSchema(client, dest) {
  assertSchemaName(dest)
  await client.query(`DROP SCHEMA IF EXISTS ${dest} CASCADE`)
  await client.query(`CREATE SCHEMA ${dest}`)
  await client.query(`GRANT ALL ON SCHEMA ${dest} TO CURRENT_USER`)
  await client.query(`SET search_path TO ${dest}, public`)

  const enums = await client.query(`
    SELECT t.typname AS name,
           array_agg(e.enumlabel ORDER BY e.enumsortorder) AS labels
    FROM pg_type t
    JOIN pg_enum e ON e.enumtypid = t.oid
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typtype = 'e'
    GROUP BY t.typname
    ORDER BY t.typname
  `)
  for (const row of enums.rows) {
    const raw = Array.isArray(row.labels)
      ? row.labels
      : String(row.labels || '')
          .replace(/^\{|\}$/g, '')
          .split(',')
          .filter(Boolean)
    const labels = raw.map((l) => `'${String(l).replace(/'/g, "''")}'`).join(', ')
    await client.query(`CREATE TYPE ${dest}.${quoteIdent(row.name)} AS ENUM (${labels})`)
  }

  const tables = await client.query(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
  )
  for (const { tablename } of tables.rows) {
    await client.query(
      `CREATE TABLE ${dest}.${quoteIdent(tablename)} (LIKE public.${quoteIdent(tablename)} INCLUDING DEFAULTS INCLUDING GENERATED INCLUDING IDENTITY INCLUDING COMMENTS)`,
    )
  }

  const enumCols = await client.query(
    `
    SELECT c.relname AS table_name, a.attname AS column_name,
           CASE WHEN t.typtype = 'e' THEN t.typname ELSE elem.typname END AS type_name,
           (t.typtype = 'b') AS is_array,
           pg_get_expr(ad.adbin, ad.adrelid) AS default_expr
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_type t ON t.oid = a.atttypid
    LEFT JOIN pg_type elem ON elem.oid = t.typelem
    LEFT JOIN pg_namespace tn ON tn.oid = t.typnamespace
    LEFT JOIN pg_namespace en ON en.oid = elem.typnamespace
    LEFT JOIN pg_attrdef ad ON ad.adrelid = a.attrelid AND ad.adnum = a.attnum
    WHERE n.nspname = $1 AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped
      AND (
        (t.typtype = 'e' AND tn.nspname = 'public')
        OR (t.typtype = 'b' AND elem.typtype = 'e' AND en.nspname = 'public')
      )
    ORDER BY c.relname, a.attnum
  `,
    [dest],
  )
  for (const col of enumCols.rows) {
    const table = `${dest}.${quoteIdent(col.table_name)}`
    const column = quoteIdent(col.column_name)
    const destType = col.is_array
      ? `${dest}.${quoteIdent(col.type_name)}[]`
      : `${dest}.${quoteIdent(col.type_name)}`
    await client.query(`ALTER TABLE ${table} ALTER COLUMN ${column} DROP DEFAULT`)
    await client.query(
      `ALTER TABLE ${table} ALTER COLUMN ${column} TYPE ${destType} USING ${column}::text::${destType}`,
    )
    if (col.default_expr) {
      await client.query(
        `ALTER TABLE ${table} ALTER COLUMN ${column} SET DEFAULT (${col.default_expr})::text::${destType}`,
      )
    }
  }

  const checks = await client.query(`
    SELECT rel.relname AS table_name, c.conname, pg_get_constraintdef(c.oid) AS def
    FROM pg_constraint c
    JOIN pg_class rel ON rel.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = rel.relnamespace
    WHERE n.nspname = 'public' AND c.contype IN ('p', 'u', 'c')
    ORDER BY c.oid
  `)
  for (const ck of checks.rows) {
    const def = String(ck.def).replace(/\bpublic\./g, `${dest}.`)
    await client.query(
      `ALTER TABLE ${dest}.${quoteIdent(ck.table_name)} ADD CONSTRAINT ${quoteIdent(ck.conname)} ${def}`,
    )
  }

  const indexes = await client.query(`
    SELECT i.indexname, i.indexdef
    FROM pg_indexes i
    WHERE i.schemaname = 'public'
      AND NOT EXISTS (
        SELECT 1 FROM pg_constraint c
        JOIN pg_class rel ON rel.oid = c.conindid
        WHERE rel.relname = i.indexname
      )
  `)
  for (const idx of indexes.rows) {
    const def = String(idx.indexdef).replace(/\bpublic\./g, `${dest}.`)
    await client.query(def)
  }

  const fks = await client.query(`
    SELECT rel.relname AS table_name, c.conname, pg_get_constraintdef(c.oid) AS def
    FROM pg_constraint c
    JOIN pg_class rel ON rel.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = rel.relnamespace
    WHERE n.nspname = 'public' AND c.contype = 'f'
    ORDER BY c.oid
  `)
  for (const fk of fks.rows) {
    const def = String(fk.def).replace(/\bpublic\./g, `${dest}.`)
    await client.query(
      `ALTER TABLE ${dest}.${quoteIdent(fk.table_name)} ADD CONSTRAINT ${quoteIdent(fk.conname)} ${def}`,
    )
  }

  const funcs = await client.query(`
    SELECT pg_get_functiondef(p.oid) AS def
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
  `)
  for (const fn of funcs.rows) {
    const def = String(fn.def).replace(/\bpublic\./g, `${dest}.`)
    await client.query(def)
  }

  const triggers = await client.query(`
    SELECT pg_get_triggerdef(t.oid) AS def
    FROM pg_trigger t
    JOIN pg_class rel ON rel.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = rel.relnamespace
    WHERE n.nspname = 'public' AND NOT t.tgisinternal
  `)
  for (const trg of triggers.rows) {
    const def = String(trg.def).replace(/\bpublic\./g, `${dest}.`)
    await client.query(def)
  }

  const hasMigrations = tables.rows.some((r) => r.tablename === '_prisma_migrations')
  if (hasMigrations) {
    await client.query(
      `INSERT INTO ${dest}."_prisma_migrations" SELECT * FROM public."_prisma_migrations"`,
    )
  }
}

module.exports = async function globalSetup(globalConfig) {
  const baseUrl = (process.env.DIRECT_URL || process.env.DATABASE_URL || LOCAL_TEST).split('?')[0]
  assertTestDatabase(baseUrl, { label: 'jest.global-setup' })

  const migrate = spawnSync(process.execPath, ['scripts/prisma-migrate-deploy.mjs'], {
    cwd: __dirname,
    env: {
      ...process.env,
      DATABASE_URL: baseUrl,
      DIRECT_URL: baseUrl,
      PRISMA_USE_DIRECT_URL: '1',
    },
    encoding: 'utf8',
  })
  if (migrate.status !== 0) {
    process.stderr.write(migrate.stdout || '')
    process.stderr.write(migrate.stderr || '')
    throw new Error('Jest globalSetup: prisma migrate deploy on public failed')
  }

  const workers = Math.max(1, Number(globalConfig.maxWorkers) || 1)
  const { Client } = require('pg')
  const admin = new Client({ connectionString: baseUrl })
  await admin.connect()
  try {
    for (let i = 1; i <= workers; i++) {
      await clonePublicSchema(admin, workerSchemaName(i))
    }
  } finally {
    await admin.end().catch(() => {})
  }
}
